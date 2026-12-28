'use client';

import gsap from 'gsap';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Factory,
  Loader2,
  MapPin,
  Pencil,
  Search,
  Send,
  ShieldCheck,
  StickyNote,
  Truck,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  DEFAULT_WAREHOUSE_ADDRESS,
  SHAREABLE_SECTIONS,
  clonePermissions,
  countEnabledSections,
  createEmptyPermissions,
  createFullPermissions,
  getEnabledSectionLabels,
  type DefaultSharePermissionsConfig,
  type DeliveryDestination,
  type RecipientPermissions,
  type ShareableSectionKey,
} from '@/lib/estimation-new/shared/permissions';
import {
  createDefaultChecklistTemplates,
  extractSharedQuestionNotesPreview,
  formatQuestionNoteDestination,
  formatSharedQuestionValue,
  type ChecklistTemplatesConfig,
} from '@/lib/estimation-new/shared/checklist';
import {fetchChecklistTemplatesFromServer} from '@/lib/estimation-new/utils/permissionsApi';
import type {Estimation, Forwarder, Supplier} from '@/lib/estimation-new/types/estimation';

export interface TransmitConfirmData {
  estimationId: string;
  mode: 'transmit' | 'permissions';
  sendToSupplier: boolean;
  supplierId: string | null;
  sendToForwarder: boolean;
  forwarderId: string | null;
  destination: DeliveryDestination;
  supplierPermissions: RecipientPermissions;
  forwarderPermissions: RecipientPermissions;
  isException: boolean;
  note: string;
}

interface TransmitModalProps {
  estimation: Estimation | null;
  mode?: 'transmit' | 'permissions';
  suppliers: Supplier[];
  forwarders: readonly Forwarder[];
  defaultPermissions: DefaultSharePermissionsConfig;
  isSavingDefaults?: boolean;
  onSaveDefaultPermissions: (next: {
    applyToAll: boolean;
    supplier: RecipientPermissions;
    forwarder: RecipientPermissions;
  }) => Promise<void> | void;
  warehouseName?: string;
  warehouseAddress?: string;
  onUpdateWarehouse?: (next: {warehouseName: string; warehouseAddress: string}) => void;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: (data: TransmitConfirmData) => Promise<void> | void;
}

type TransmitTabId = 'supplier' | 'forwarder' | 'permissions' | 'delivery';

const TAB_ORDER_FULL: readonly {id: TransmitTabId; num: string; label: string}[] = [
  {id: 'supplier', num: '1', label: 'Fournisseur'},
  {id: 'forwarder', num: '2', label: 'Transitaire'},
  {id: 'permissions', num: '3', label: 'Permissions'},
  {id: 'delivery', num: '4', label: 'Livraison'},
];

const TAB_ORDER_COMPACT: readonly {id: TransmitTabId; num: string; label: string}[] = [
  {id: 'supplier', num: '1', label: 'Fournisseur'},
  {id: 'forwarder', num: '2', label: 'Transitaire'},
  {id: 'delivery', num: '3', label: 'Livraison'},
];

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

// Two-spring pill constants adapted from Animorio's inbox tabs
const PILL_STIFFNESS = 380;
const PILL_STRETCH = 0.5;
const PILL_DAMPING = 26;
const PILL_SQUASH = 0.12;
const BADGE_ROW_H = 18;
const BADGE_ROLL_DUR = 0.4;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const SELECTED_COMBO_CLASSES =
  'border-emerald-500/85 bg-emerald-50/85 ring-1 ring-emerald-500/35 shadow-[0_0_0_1px_rgba(16,185,129,0.2),0_0_20px_-4px_rgba(16,185,129,0.45)] dark:border-[#4fdc9f]/85 dark:bg-[#4fdc9f]/[0.09] dark:ring-[#4fdc9f]/40 dark:shadow-[0_0_22px_-4px_rgba(79,220,159,0.48)]';

const IDLE_COMBO_CLASSES =
  'border-[var(--line)] bg-slate-900/[0.02] hover:border-[var(--line-strong)] dark:bg-white/[0.02]';

function getInitials(name: string, contactName?: string, fallback = 'PX'): string {
  const source = contactName?.trim() || name.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function PartnerAvatar({
  name,
  contactName,
  avatarUrl,
  size = 'md',
  selected = false,
  tone = 'supplier',
}: {
  name: string;
  contactName?: string;
  avatarUrl?: string;
  size?: 'sm' | 'md';
  selected?: boolean;
  tone?: 'supplier' | 'forwarder';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const dim = size === 'sm' ? 'h-8 w-8 text-[10.5px]' : 'h-10 w-10 text-xs';
  const ring = selected
    ? 'ring-2 ring-emerald-500/85 ring-offset-2 ring-offset-white dark:ring-[#4fdc9f]/90 dark:ring-offset-[#0e1014]'
    : 'ring-1 ring-[var(--line-strong)]';

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  if (avatarUrl && !imgFailed) {
    return (
      <span
        className={`relative inline-flex shrink-0 overflow-hidden rounded-full bg-slate-200 transition-shadow dark:bg-white/10 ${dim} ${ring}`}
      >
        <img
          src={avatarUrl}
          alt={contactName || name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      </span>
    );
  }

  const fallbackTone =
    tone === 'forwarder'
      ? 'bg-gradient-to-br from-[#d4f7ff] to-[#7ee2f5] text-[#0b2530]'
      : 'bg-slate-900/[0.08] text-[var(--ink-soft)] dark:bg-white/[0.1]';

  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold transition-shadow ${fallbackTone} ${dim} ${ring}`}
    >
      {getInitials(name, contactName, tone === 'forwarder' ? 'TR' : 'FR')}
    </span>
  );
}

/** Rolling/draining tab counter badge with self-drawing completion check. */
function TabCounterIndicator({
  count,
  checked,
}: {
  count: number;
  checked: boolean;
}) {
  const clamped = Math.max(0, Math.min(99, Math.floor(count)));
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const innerRef = useRef<HTMLSpanElement | null>(null);
  const tensRef = useRef<HTMLSpanElement | null>(null);
  const onesRef = useRef<HTMLSpanElement | null>(null);
  const checkWrapRef = useRef<HTMLSpanElement | null>(null);
  const checkPathRef = useRef<SVGPathElement | null>(null);

  const prevCountRef = useRef<number>(clamped);
  const prevCheckedRef = useRef<boolean>(checked && clamped === 0);
  const initializedRef = useRef(false);

  const showCheck = checked && clamped === 0;

  useLayoutEffect(() => {
    const badge = badgeRef.current;
    const tens = tensRef.current;
    const ones = onesRef.current;
    const checkWrap = checkWrapRef.current;
    const checkPath = checkPathRef.current;
    if (!badge || !tens || !ones || !checkWrap) return;

    const t = Math.floor(clamped / 10);
    const o = clamped % 10;
    gsap.set(tens, {y: -t * BADGE_ROW_H});
    gsap.set(ones, {y: -o * BADGE_ROW_H});
    gsap.set(badge, {
      maxWidth: clamped > 0 ? 34 : 0,
      marginLeft: clamped > 0 ? 6 : 0,
      autoAlpha: clamped > 0 ? 1 : 0,
      scale: clamped > 0 ? 1 : 0.4,
    });
    gsap.set(checkWrap, {
      maxWidth: showCheck ? 16 : 0,
      marginLeft: showCheck ? 6 : 0,
      autoAlpha: showCheck ? 1 : 0,
      scale: showCheck ? 1 : 0.5,
    });
    if (checkPath) {
      const len = checkPath.getTotalLength();
      gsap.set(checkPath, {
        strokeDasharray: len,
        strokeDashoffset: showCheck ? 0 : len,
      });
    }
    initializedRef.current = true;
    prevCountRef.current = clamped;
    prevCheckedRef.current = showCheck;

    return () => {
      gsap.killTweensOf([badge, innerRef.current, tens, ones, checkWrap, checkPath]);
    };
    // Initial synchronous positioning only; transitions run in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!initializedRef.current) return;
    const badge = badgeRef.current;
    const inner = innerRef.current;
    const tens = tensRef.current;
    const ones = onesRef.current;
    const checkWrap = checkWrapRef.current;
    const checkPath = checkPathRef.current;
    if (!badge || !inner || !tens || !ones || !checkWrap) return;

    const reduced = prefersReducedMotion();
    const prev = prevCountRef.current;
    const prevShowCheck = prevCheckedRef.current;
    const nextTens = Math.floor(clamped / 10);
    const nextOnes = clamped % 10;

    if (clamped !== prev) {
      if (reduced) {
        gsap.set(tens, {y: -nextTens * BADGE_ROW_H});
        gsap.set(ones, {y: -nextOnes * BADGE_ROW_H});
        gsap.set(badge, {
          maxWidth: clamped > 0 ? 34 : 0,
          marginLeft: clamped > 0 ? 6 : 0,
          autoAlpha: clamped > 0 ? 1 : 0,
          scale: 1,
        });
      } else if (clamped > 0 && prev === 0) {
        gsap.set(tens, {y: -nextTens * BADGE_ROW_H});
        gsap.set(ones, {y: -nextOnes * BADGE_ROW_H});
        gsap.fromTo(
          badge,
          {maxWidth: 0, marginLeft: 0, autoAlpha: 0, scale: 0.4},
          {
            maxWidth: 34,
            marginLeft: 6,
            autoAlpha: 1,
            scale: 1,
            duration: 0.48,
            ease: 'back.out(2.2)',
            overwrite: true,
          },
        );
        gsap.fromTo(
          inner,
          {scale: 1.24},
          {scale: 1, duration: 0.62, ease: 'elastic.out(1, 0.45)', overwrite: true},
        );
      } else if (clamped === 0 && prev > 0) {
        gsap.to(tens, {y: 0, duration: BADGE_ROLL_DUR * 0.85, ease: 'power3.out', overwrite: true});
        gsap.to(ones, {y: 0, duration: BADGE_ROLL_DUR * 0.85, ease: 'power3.out', overwrite: true});
        gsap.to(badge, {
          maxWidth: 0,
          marginLeft: 0,
          autoAlpha: 0,
          scale: 0.4,
          duration: 0.28,
          delay: BADGE_ROLL_DUR * 0.48,
          ease: 'power3.in',
          overwrite: true,
        });
      } else {
        gsap.to(tens, {
          y: -nextTens * BADGE_ROW_H,
          duration: BADGE_ROLL_DUR,
          ease: 'back.out(1.6)',
          overwrite: true,
        });
        gsap.to(ones, {
          y: -nextOnes * BADGE_ROW_H,
          duration: BADGE_ROLL_DUR,
          ease: 'back.out(1.6)',
          overwrite: true,
        });
        if (clamped > prev) {
          gsap.fromTo(
            inner,
            {scale: 1.18},
            {scale: 1, duration: 0.52, ease: 'elastic.out(1, 0.5)', overwrite: true},
          );
        }
      }
      prevCountRef.current = clamped;
    }

    if (showCheck !== prevShowCheck) {
      if (reduced) {
        gsap.set(checkWrap, {
          maxWidth: showCheck ? 16 : 0,
          marginLeft: showCheck ? 6 : 0,
          autoAlpha: showCheck ? 1 : 0,
          scale: 1,
        });
        if (checkPath) {
          const len = checkPath.getTotalLength();
          gsap.set(checkPath, {strokeDashoffset: showCheck ? 0 : len});
        }
      } else if (showCheck) {
        const waitForDrain = prev > 0 && clamped === 0 ? 0.26 : 0;
        gsap.fromTo(
          checkWrap,
          {maxWidth: 0, marginLeft: 0, autoAlpha: 0, scale: 0.5},
          {
            maxWidth: 16,
            marginLeft: 6,
            autoAlpha: 1,
            scale: 1,
            duration: 0.34,
            delay: waitForDrain,
            ease: 'back.out(2)',
            overwrite: true,
          },
        );
        if (checkPath) {
          const len = checkPath.getTotalLength();
          gsap.fromTo(
            checkPath,
            {strokeDasharray: len, strokeDashoffset: len},
            {
              strokeDashoffset: 0,
              duration: 0.38,
              delay: waitForDrain + 0.08,
              ease: 'power2.out',
              overwrite: true,
            },
          );
        }
      } else {
        gsap.to(checkWrap, {
          maxWidth: 0,
          marginLeft: 0,
          autoAlpha: 0,
          scale: 0.5,
          duration: 0.2,
          ease: 'power2.in',
          overwrite: true,
        });
      }
      prevCheckedRef.current = showCheck;
    }
  }, [clamped, showCheck]);

  return (
    <>
      <span ref={badgeRef} className="tm-badge" aria-hidden="true">
        <span ref={innerRef} className="tm-badge__in">
          <span className="tm-badge__reel">
            <span
              className={`tm-badge__tens-wrap ${clamped >= 10 ? 'tm-badge__tens-wrap--show' : ''}`}
            >
              <span ref={tensRef} className="tm-badge__col">
                {DIGITS.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
            <span ref={onesRef} className="tm-badge__col">
              {DIGITS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        </span>
      </span>
      <span ref={checkWrapRef} className="tm-tab__check" aria-hidden="true">
        <svg viewBox="0 0 16 16">
          <path ref={checkPathRef} d="M3.2 8.4 6.5 11.5 12.8 4.8" />
        </svg>
      </span>
    </>
  );
}

/** Vertical cross-sliding status readout with self-drawing check SVG. */
function FooterStatusLine({text, done}: {text: string; done: boolean}) {
  const [slotA, setSlotA] = useState({text, done});
  const [slotB, setSlotB] = useState({text: '', done: false});
  const activeSlotRef = useRef<'a' | 'b'>('a');
  const lineARef = useRef<HTMLSpanElement | null>(null);
  const lineBRef = useRef<HTMLSpanElement | null>(null);
  const prevKeyRef = useRef<string>(`${done ? '1' : '0'}:${text}`);

  useLayoutEffect(() => {
    const a = lineARef.current;
    const b = lineBRef.current;
    if (a) gsap.set(a, {y: 0, autoAlpha: 1});
    if (b) gsap.set(b, {y: 14, autoAlpha: 0});
    return () => {
      gsap.killTweensOf([a, b]);
    };
  }, []);

  useEffect(() => {
    const key = `${done ? '1' : '0'}:${text}`;
    if (key === prevKeyRef.current) return;
    prevKeyRef.current = key;

    const outgoingIsA = activeSlotRef.current === 'a';
    const nextSlot = outgoingIsA ? 'b' : 'a';
    activeSlotRef.current = nextSlot;

    if (nextSlot === 'a') setSlotA({text, done});
    else setSlotB({text, done});

    const outEl = outgoingIsA ? lineARef.current : lineBRef.current;
    const inEl = outgoingIsA ? lineBRef.current : lineARef.current;
    const reduced = prefersReducedMotion();

    window.requestAnimationFrame(() => {
      if (outEl) {
        gsap.to(outEl, {
          y: reduced ? 0 : -14,
          autoAlpha: 0,
          duration: reduced ? 0.15 : 0.24,
          ease: 'power2.in',
          overwrite: true,
        });
      }
      if (inEl) {
        gsap.fromTo(
          inEl,
          {y: reduced ? 0 : 14, autoAlpha: 0},
          {
            y: 0,
            autoAlpha: 1,
            duration: reduced ? 0.18 : 0.36,
            delay: reduced ? 0 : 0.06,
            ease: 'power3.out',
            overwrite: true,
          },
        );
        const tick = inEl.querySelector<SVGPathElement>('path');
        if (tick && done && !reduced) {
          const len = tick.getTotalLength();
          gsap.fromTo(
            tick,
            {strokeDasharray: len, strokeDashoffset: len},
            {strokeDashoffset: 0, duration: 0.42, delay: 0.18, ease: 'power2.out', overwrite: true},
          );
        }
      }
    });
  }, [text, done]);

  return (
    <span className="tm-foot__state" aria-live="polite" aria-atomic="true">
      <span
        ref={lineARef}
        className={`tm-foot__line ${slotA.done ? 'tm-foot__line--done' : ''}`}
      >
        {slotA.done && (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.5 8.4 6.6 11.4 12.6 4.8" />
          </svg>
        )}
        <span className="truncate">{slotA.text}</span>
      </span>
      <span
        ref={lineBRef}
        className={`tm-foot__line ${slotB.done ? 'tm-foot__line--done' : ''}`}
      >
        {slotB.done && (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.5 8.4 6.6 11.4 12.6 4.8" />
          </svg>
        )}
        <span className="truncate">{slotB.text}</span>
      </span>
    </span>
  );
}

function PermissionSwitch({
  checked,
  disabled,
  label,
  size = 'md',
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  size?: 'sm' | 'md' | 'lg';
  onChange: (next: boolean) => void;
}) {
  const track =
    size === 'sm' ? 'h-4 w-7' : size === 'lg' ? 'h-6 w-11' : 'h-5 w-9';
  const thumb =
    size === 'sm' ? 'h-3 w-3' : size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const shift =
    size === 'sm'
      ? checked
        ? 'translate-x-[13px]'
        : 'translate-x-[2px]'
      : size === 'lg'
        ? checked
          ? 'translate-x-[22px]'
          : 'translate-x-[3px]'
        : checked
          ? 'translate-x-[17px]'
          : 'translate-x-[2px]';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--tm-card)] disabled:cursor-not-allowed disabled:opacity-35 ${track} ${
        checked
          ? 'border-transparent bg-[var(--accent)]'
          : 'border-[var(--line-strong)] bg-slate-900/[0.08] dark:bg-white/[0.09]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none inline-block rounded-full bg-white shadow-sm transition-transform ${thumb} ${shift}`}
      />
    </button>
  );
}

interface PartnerItem {
  id: string;
  name: string;
  city: string;
  country: string;
  contactName: string;
  email: string;
  meta: string;
  avatarUrl?: string;
}

function PartnerPicker({
  items,
  selectedId,
  disabled,
  listboxId,
  groupLabel,
  emptyLabel,
  searchPlaceholder,
  tone,
  onSelect,
}: {
  items: PartnerItem[];
  selectedId: string;
  disabled?: boolean;
  listboxId: string;
  groupLabel: string;
  emptyLabel: string;
  searchPlaceholder: string;
  tone: 'supplier' | 'forwarder';
  onSelect: (id: string) => void;
}) {
  const [comboOpen, setComboOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const comboContainerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const useCombobox = items.length > 3;
  const selectedItem = items.find((item) => item.id === selectedId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      [item.name, item.contactName, item.city, item.country, item.email].some((f) =>
        f.toLowerCase().includes(q),
      ),
    );
  }, [items, query]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [query, comboOpen]);

  useEffect(() => {
    if (!comboOpen) return;
    window.requestAnimationFrame(() => searchInputRef.current?.focus());
    const handlePointerDown = (e: MouseEvent) => {
      if (comboContainerRef.current && !comboContainerRef.current.contains(e.target as Node)) {
        setComboOpen(false);
      }
    };
    const handleEscapeCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setComboOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEscapeCapture, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEscapeCapture, true);
    };
  }, [comboOpen]);

  if (useCombobox) {
    return (
      <div ref={comboContainerRef} data-tm-row className={`relative ${disabled ? 'opacity-50' : ''}`}>
        <button
          type="button"
          disabled={disabled}
          role="combobox"
          aria-expanded={comboOpen}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          onClick={() => setComboOpen((prev) => !prev)}
          className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all disabled:cursor-not-allowed ${
            selectedItem && !disabled ? SELECTED_COMBO_CLASSES : IDLE_COMBO_CLASSES
          }`}
        >
          {selectedItem ? (
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <PartnerAvatar
                name={selectedItem.name}
                contactName={selectedItem.contactName}
                avatarUrl={selectedItem.avatarUrl}
                size="md"
                selected={!disabled}
                tone={tone}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-[var(--ink)]">
                  {selectedItem.name}
                </p>
                <p className="truncate text-xs text-[var(--muted)]">
                  {selectedItem.contactName} · {selectedItem.city}
                </p>
              </div>
            </div>
          ) : (
            <span className="text-[13px] text-[var(--muted)]">{emptyLabel}</span>
          )}
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${
              comboOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {comboOpen && !disabled && (
          <div className="mt-2 overflow-hidden rounded-2xl border border-[var(--line-strong)] bg-[var(--tm-card)] shadow-xl">
            <div className="flex items-center gap-2 border-b border-[var(--line)] px-3.5 py-2.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlightIndex((i) =>
                      filtered.length === 0 ? 0 : (i + 1) % filtered.length,
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlightIndex((i) =>
                      filtered.length === 0 ? 0 : (i - 1 + filtered.length) % filtered.length,
                    );
                  } else if (e.key === 'Enter' && filtered[highlightIndex]) {
                    e.preventDefault();
                    onSelect(filtered[highlightIndex].id);
                    setComboOpen(false);
                    setQuery('');
                  }
                }}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-xs text-[var(--ink)] placeholder:text-[var(--faint)] focus:outline-none"
              />
            </div>
            <div
              id={listboxId}
              role="listbox"
              className="max-h-60 divide-y divide-[var(--line)]/60 overflow-y-auto p-1.5"
            >
              {filtered.length === 0 ? (
                <p className="px-3 py-5 text-center text-xs text-[var(--muted)]">
                  Aucun résultat pour « {query} ».
                </p>
              ) : (
                filtered.map((item, idx) => {
                  const isSelected = item.id === selectedId;
                  const isHighlighted = idx === highlightIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onClick={() => {
                        onSelect(item.id);
                        setComboOpen(false);
                        setQuery('');
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-emerald-500/12 text-[var(--ink)] dark:bg-[#4fdc9f]/14'
                          : isHighlighted
                            ? 'bg-slate-900/[0.05] dark:bg-white/[0.06]'
                            : 'hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <PartnerAvatar
                        name={item.name}
                        contactName={item.contactName}
                        avatarUrl={item.avatarUrl}
                        size="sm"
                        selected={isSelected}
                        tone={tone}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[13px] font-semibold text-[var(--ink)]">
                            {item.name}
                          </span>
                          <span className="shrink-0 text-[11px] text-[var(--muted)]">
                            {item.city}
                          </span>
                        </div>
                        <p className="truncate text-[11.5px] text-[var(--ink-soft)]">
                          {item.contactName} · {item.meta}
                        </p>
                      </div>
                      {isSelected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-emerald-600 dark:text-[#4fdc9f]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div role="radiogroup" aria-label={groupLabel} className="space-y-2.5">
      {items.map((item) => {
        const checked = selectedId === item.id && !disabled;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={checked}
            disabled={disabled}
            data-tm-row
            onClick={() => onSelect(item.id)}
            className={`tm-row group ${checked ? 'tm-row--selected' : ''}`}
          >
            <PartnerAvatar
              name={item.name}
              contactName={item.contactName}
              avatarUrl={item.avatarUrl}
              size="md"
              selected={checked}
              tone={tone}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[13.5px] font-semibold text-[var(--ink)]">
                  {item.name}
                </span>
                <span className="shrink-0 text-[11.5px] text-[var(--muted)]">
                  {item.city}
                  {item.country && item.country !== 'France' ? `, ${item.country}` : ''}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-[var(--ink-soft)]">
                {item.contactName}
                <span className="mx-1.5 text-[var(--faint)]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[var(--muted)]">{item.meta}</span>
              </p>
            </div>
            <span className="flex shrink-0 items-center gap-1.5">
              {checked ? (
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm dark:bg-[#4fdc9f] dark:text-[#071912]">
                  <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                </span>
              ) : (
                <ChevronRight
                  className="h-4 w-4 text-[var(--faint)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--ink-soft)]"
                  aria-hidden="true"
                />
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface TransmitModalContentProps extends Omit<TransmitModalProps, 'estimation'> {
  estimation: Estimation;
}

function TransmitModalContent({
  estimation,
  mode = 'transmit',
  suppliers,
  forwarders,
  defaultPermissions,
  isSavingDefaults = false,
  onSaveDefaultPermissions,
  warehouseName = 'Entrepôt PixiaTech',
  warehouseAddress = DEFAULT_WAREHOUSE_ADDRESS,
  onUpdateWarehouse,
  isSubmitting = false,
  onClose,
  onConfirm,
}: TransmitModalContentProps) {
  const isPermissionsMode = mode === 'permissions';
  const isAlreadyConfigured =
    isPermissionsMode ||
    estimation.status === 'retourne' ||
    Boolean(estimation.sharePermissions?.updatedAt);
  const applyToAll = defaultPermissions.applyToAll;
  const hasConfiguredDefaults =
    countEnabledSections(defaultPermissions.supplier) > 0 ||
    countEnabledSections(defaultPermissions.forwarder) > 0;
  const effectiveApplyToAllDefaults = applyToAll && hasConfiguredDefaults;

  const initialTab: TransmitTabId = isPermissionsMode ? 'permissions' : 'supplier';

  const [activeTab, setActiveTab] = useState<TransmitTabId>(initialTab);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [isException, setIsException] = useState(() =>
    Boolean(isAlreadyConfigured && estimation.sharePermissions?.isException),
  );
  const [sendToSupplier, setSendToSupplier] = useState(
    () => (isPermissionsMode ? Boolean(estimation.supplierId) : true),
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState(() => estimation.supplierId ?? '');
  const [sendToForwarder, setSendToForwarder] = useState(() => Boolean(estimation.forwarderId));
  const [selectedForwarderId, setSelectedForwarderId] = useState(
    () => estimation.forwarderId ?? '',
  );
  const [forwarderTouched, setForwarderTouched] = useState(
    () => isAlreadyConfigured || Boolean(estimation.forwarderId),
  );
  const [destination, setDestination] = useState<DeliveryDestination>(() =>
    estimation.deliveryDestination === 'client' ||
    estimation.sharePermissions?.destination === 'client' ||
    estimation.directDelivery
      ? 'client'
      : 'warehouse',
  );
  // Existing orders keep their saved permissions; new transmissions always inherit global defaults unless Exception is enabled.
  const [supplierPerms, setSupplierPerms] = useState<RecipientPermissions>(() =>
    isAlreadyConfigured
      ? clonePermissions(estimation.sharePermissions?.supplier)
      : clonePermissions(defaultPermissions.supplier),
  );
  const [forwarderPerms, setForwarderPerms] = useState<RecipientPermissions>(() =>
    isAlreadyConfigured
      ? clonePermissions(estimation.sharePermissions?.forwarder)
      : clonePermissions(defaultPermissions.forwarder),
  );
  const [note, setNote] = useState(() => estimation.supplierNotes || '');
  const [deliveryVisited, setDeliveryVisited] = useState(() => isAlreadyConfigured);
  const [editingWarehouse, setEditingWarehouse] = useState(false);
  const [draftWarehouseName, setDraftWarehouseName] = useState('');
  const [draftWarehouseAddress, setDraftWarehouseAddress] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [checklistTemplates, setChecklistTemplates] = useState<ChecklistTemplatesConfig>(() =>
    createDefaultChecklistTemplates(),
  );

  useEffect(() => {
    let active = true;
    void fetchChecklistTemplatesFromServer()
      .then((res) => {
        if (active && res?.templates) setChecklistTemplates(res.templates);
      })
      .catch(() => {
        // Keep default templates for preview if server fetch fails.
      });
    return () => {
      active = false;
    };
  }, [estimation.id]);

  const sharedNotesPreview = useMemo(
    () =>
      extractSharedQuestionNotesPreview(
        checklistTemplates,
        estimation.checklist,
        estimation.mode === 'location' ? 'location' : 'vente',
      ),
    [checklistTemplates, estimation.checklist, estimation.mode],
  );
  const supplierSharedNotes = useMemo(
    () =>
      sharedNotesPreview.filter(
        (item) => item.shareWithSupplier && item.hasSendableContent,
      ),
    [sharedNotesPreview],
  );
  const forwarderSharedNotes = useMemo(
    () =>
      sharedNotesPreview.filter(
        (item) => item.shareWithForwarder && item.hasSendableContent,
      ),
    [sharedNotesPreview],
  );
  const emptySharedWarnings = useMemo(
    () => sharedNotesPreview.filter((item) => !item.hasSendableContent),
    [sharedNotesPreview],
  );

  // Transmit mode ALWAYS stays at 3 steps (Fournisseur, Transitaire, Livraison).
  // Global permissions live in Paramètres -> Permissions; per-order overrides use the bottom-left Exception switch.
  const showPermissionsTab = isPermissionsMode;
  const visibleTabs = isPermissionsMode ? TAB_ORDER_FULL : TAB_ORDER_COMPACT;

  const cardRef = useRef<HTMLElement | null>(null);
  const glowRef = useRef<HTMLSpanElement | null>(null);
  const tabsBoxRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const shineRef = useRef<HTMLSpanElement | null>(null);
  const tabBtnMapRef = useRef<Record<TransmitTabId, HTMLButtonElement | null>>({
    supplier: null,
    forwarder: null,
    permissions: null,
    delivery: null,
  });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const paneRef = useRef<HTMLDivElement | null>(null);

  const visibleTabsRef = useRef(visibleTabs);
  visibleTabsRef.current = visibleTabs;

  const activeIndex = Math.max(
    0,
    visibleTabs.findIndex((t) => t.id === activeTab),
  );
  const activeIndexRef = useRef<number>(activeIndex);
  activeIndexRef.current = activeIndex;
  const activeTabRef = useRef<TransmitTabId>(activeTab);
  activeTabRef.current = activeTab;

  const slideDirRef = useRef<number>(0);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearAutoAdvance, [clearAutoAdvance]);

  const triggerPillShine = useCallback(() => {
    const shine = shineRef.current;
    if (!shine || prefersReducedMotion()) return;
    gsap.fromTo(
      shine,
      {xPercent: -120},
      {xPercent: 120, duration: 0.78, ease: 'power2.inOut', delay: 0.1, overwrite: true},
    );
  }, []);

  const switchTab = useCallback(
    (nextTab: TransmitTabId, opts?: {bounce?: boolean; keepTimer?: boolean}) => {
      if (!opts?.keepTimer) clearAutoAdvance();
      const tabs = visibleTabsRef.current;
      const resolvedTab =
        nextTab === 'permissions' && !tabs.some((t) => t.id === 'permissions')
          ? 'delivery'
          : nextTab;
      const nextIdx = Math.max(
        0,
        tabs.findIndex((t) => t.id === resolvedTab),
      );
      const prevIdx = step === 'confirm' ? tabs.length : activeIndexRef.current;
      if (resolvedTab === activeTabRef.current && step === 'edit') return;

      slideDirRef.current = Math.sign(nextIdx - prevIdx) || 1;
      setStep('edit');
      setActiveTab(resolvedTab);
      if (resolvedTab === 'delivery') setDeliveryVisited(true);
      setEditingWarehouse(false);
      setSubmitError(null);
      triggerPillShine();

      if (opts?.bounce && !prefersReducedMotion()) {
        const btn = tabBtnMapRef.current[resolvedTab];
        if (btn) {
          gsap.fromTo(
            btn,
            {scale: 0.96},
            {scale: 1, duration: 0.44, ease: 'back.out(3)', overwrite: true},
          );
        }
      }
    },
    [clearAutoAdvance, step, triggerPillShine],
  );

  // If global defaults load or toggle ON while on Permissions tab in transmit mode, move smoothly to Delivery.
  useEffect(() => {
    if (!showPermissionsTab && activeTab === 'permissions') {
      slideDirRef.current = 1;
      setActiveTab('delivery');
      setDeliveryVisited(true);
    }
  }, [activeTab, showPermissionsTab]);

  // Keep transmit-mode non-exception preview synced with freshly loaded global defaults.
  useEffect(() => {
    if (!isPermissionsMode && !isAlreadyConfigured && !isException) {
      setSupplierPerms(clonePermissions(defaultPermissions.supplier));
      setForwarderPerms(clonePermissions(defaultPermissions.forwarder));
    }
  }, [defaultPermissions, isAlreadyConfigured, isException, isPermissionsMode]);

  const goToConfirm = useCallback(() => {
    clearAutoAdvance();
    slideDirRef.current = 1;
    setEditingWarehouse(false);
    setSubmitError(null);
    setStep('confirm');
  }, [clearAutoAdvance]);

  const backFromConfirm = useCallback(() => {
    clearAutoAdvance();
    slideDirRef.current = -1;
    setSubmitError(null);
    setStep('edit');
  }, [clearAutoAdvance]);

  const scheduleAutoAdvance = useCallback(
    (nextTab: TransmitTabId, delayMs = 310) => {
      clearAutoAdvance();
      const ms = prefersReducedMotion() ? 130 : delayMs;
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        switchTab(nextTab, {keepTimer: true});
      }, ms);
    },
    [clearAutoAdvance, switchTab],
  );

  const handleModalClose = useCallback(() => {
    if (isSubmitting) return;
    clearAutoAdvance();
    if (editingWarehouse) {
      setEditingWarehouse(false);
      return;
    }
    if (step === 'confirm') {
      backFromConfirm();
      return;
    }
    onClose();
  }, [backFromConfirm, clearAutoAdvance, editingWarehouse, isSubmitting, onClose, step]);

  // Body scroll lock & Escape handler
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleModalClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [handleModalClose]);

  // Card entrance animation (Animorio rise + settle)
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || prefersReducedMotion()) return;
    const tween = gsap.fromTo(
      card,
      {y: 16, autoAlpha: 0, scale: 0.985},
      {y: 0, autoAlpha: 1, scale: 1, duration: 0.48, ease: 'power3.out', clearProps: 'transform'},
    );
    return () => {
      tween.kill();
    };
  }, []);

  // Two-spring stretching glass pill & sliding top ambient glow
  useLayoutEffect(() => {
    const tabsBox = tabsBoxRef.current;
    const pill = pillRef.current;
    const glow = glowRef.current;
    if (!tabsBox || !pill) return;

    const getTarget = (): [number, number] => {
      const btn = tabBtnMapRef.current[activeTabRef.current];
      if (!btn) return [0, 10];
      return [btn.offsetLeft, btn.offsetLeft + btn.offsetWidth];
    };

    const edge = {L: 0, R: 10, vL: 0, vR: 0};
    let lastGlowX = Number.NaN;
    let settled = false;

    const glowTo = glow
      ? gsap.quickTo(glow, 'x', {duration: 0.85, ease: 'power3.out'})
      : null;

    const snapNow = () => {
      const [tL, tR] = getTarget();
      edge.L = tL;
      edge.R = tR;
      edge.vL = 0;
      edge.vR = 0;
      pill.style.width = `${Math.max(12, tR - tL).toFixed(2)}px`;
      pill.style.transform = `translateX(${tL.toFixed(2)}px) scaleY(1)`;
      if (glow) {
        const gx = tabsBox.offsetLeft + (tL + tR) / 2 - glow.offsetWidth / 2;
        gsap.set(glow, {x: gx});
        lastGlowX = gx;
      }
      settled = true;
    };

    snapNow();

    const tick = (_time: number, delta: number) => {
      const [tL, tR] = getTarget();
      const reduced = prefersReducedMotion();

      const dxL = tL - edge.L;
      const dxR = tR - edge.R;
      const isMoving =
        Math.abs(dxL) > 0.08 ||
        Math.abs(dxR) > 0.08 ||
        Math.abs(edge.vL) > 0.1 ||
        Math.abs(edge.vR) > 0.1;

      if (!isMoving) {
        if (!settled) {
          edge.L = tL;
          edge.R = tR;
          edge.vL = 0;
          edge.vR = 0;
          pill.style.width = `${Math.max(12, tR - tL).toFixed(2)}px`;
          pill.style.transform = `translateX(${tL.toFixed(2)}px) scaleY(1)`;
          settled = true;
        }
        return;
      }

      settled = false;

      if (reduced) {
        edge.L = tL;
        edge.R = tR;
        edge.vL = 0;
        edge.vR = 0;
      } else {
        const dt = Math.min(delta, 34) / 1000;
        const goingRight = (tL + tR) / 2 > (edge.L + edge.R) / 2;
        const kL = goingRight ? PILL_STIFFNESS * PILL_STRETCH : PILL_STIFFNESS;
        const kR = goingRight ? PILL_STIFFNESS : PILL_STIFFNESS * PILL_STRETCH;
        const dL = PILL_DAMPING * Math.sqrt(kL / PILL_STIFFNESS);
        const dR = PILL_DAMPING * Math.sqrt(kR / PILL_STIFFNESS);
        const substeps = 4;
        const h = dt / substeps;
        for (let s = 0; s < substeps; s++) {
          edge.vL += (kL * (tL - edge.L) - dL * edge.vL) * h;
          edge.vR += (kR * (tR - edge.R) - dR * edge.vR) * h;
          edge.L += edge.vL * h;
          edge.R += edge.vR * h;
        }
      }

      const w = Math.max(12, edge.R - edge.L);
      const speed = Math.min(1, Math.abs(edge.vL + edge.vR) / 2 / 1600);
      pill.style.width = `${w.toFixed(2)}px`;
      pill.style.transform = `translateX(${edge.L.toFixed(2)}px) scaleY(${(
        1 -
        PILL_SQUASH * speed
      ).toFixed(4)})`;

      if (glow && glowTo) {
        const gx = tabsBox.offsetLeft + (edge.L + edge.R) / 2 - glow.offsetWidth / 2;
        if (Math.abs(gx - lastGlowX) > 0.5) {
          lastGlowX = gx;
          if (reduced) gsap.set(glow, {x: gx});
          else glowTo(gx);
        }
      }
    };

    gsap.ticker.add(tick);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        settled = false;
      });
      ro.observe(tabsBox);
    }

    return () => {
      gsap.ticker.remove(tick);
      ro?.disconnect();
    };
  }, []);

  // Directional slide + staggered row entrance whenever the active pane changes
  const paneKey = step === 'confirm' ? 'confirm' : activeTab;
  useLayoutEffect(() => {
    if (stageRef.current) stageRef.current.scrollTop = 0;
    const pane = paneRef.current;
    if (!pane) return;
    const dir = slideDirRef.current;
    if (dir === 0) return;

    const reduced = prefersReducedMotion();
    const ctx = gsap.context(() => {
      const rows = pane.querySelectorAll<HTMLElement>('[data-tm-row]');
      if (rows.length > 0 && !reduced) {
        gsap.fromTo(
          pane,
          {autoAlpha: 0},
          {autoAlpha: 1, duration: 0.2, ease: 'power1.out', clearProps: 'opacity,visibility'},
        );
        gsap.fromTo(
          rows,
          {x: dir * 24, autoAlpha: 0},
          {
            x: 0,
            autoAlpha: 1,
            duration: 0.42,
            stagger: 0.04,
            ease: 'power3.out',
            clearProps: 'transform,opacity,visibility',
          },
        );
      } else {
        gsap.fromTo(
          pane,
          {x: reduced ? 0 : dir * 22, autoAlpha: 0},
          {
            x: 0,
            autoAlpha: 1,
            duration: reduced ? 0.16 : 0.34,
            ease: 'power3.out',
            clearProps: 'transform,opacity,visibility',
          },
        );
      }
    }, pane);

    return () => ctx.revert();
  }, [paneKey]);

  const supplierItems = useMemo<PartnerItem[]>(
    () =>
      suppliers.map((s) => ({
        id: s.id,
        name: s.name,
        city: s.city,
        country: s.country,
        contactName: s.contactName,
        email: s.email,
        meta: `Délai : ${s.leadTimeDays}`,
        avatarUrl: s.avatarUrl,
      })),
    [suppliers],
  );

  const forwarderItems = useMemo<PartnerItem[]>(
    () =>
      forwarders.map((f) => ({
        id: f.id,
        name: f.name,
        city: f.city,
        country: f.country,
        contactName: f.contactName,
        email: f.email,
        meta: f.specialties,
        avatarUrl: f.avatarUrl,
      })),
    [forwarders],
  );

  const isResend = !isPermissionsMode && estimation.status === 'retourne';
  const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId) ?? null;
  const selectedForwarder = forwarders.find((f) => f.id === selectedForwarderId) ?? null;
  const resolvedWarehouseName = warehouseName?.trim() || 'Entrepôt PixiaTech';
  const resolvedWarehouse = warehouseAddress?.trim() || DEFAULT_WAREHOUSE_ADDRESS;
  const clientAddress = estimation.client?.address?.trim() || '';

  const openWarehouseEditor = () => {
    setDraftWarehouseName(resolvedWarehouseName);
    setDraftWarehouseAddress(resolvedWarehouse);
    setEditingWarehouse(true);
  };

  const saveWarehouseDraft = () => {
    const nextAddress = draftWarehouseAddress.trim();
    if (!nextAddress || !onUpdateWarehouse) return;
    onUpdateWarehouse({
      warehouseName: draftWarehouseName.trim() || 'Entrepôt PixiaTech',
      warehouseAddress: nextAddress,
    });
    setDeliveryVisited(true);
    setEditingWarehouse(false);
  };

  const hasValidSupplier = isPermissionsMode || !sendToSupplier || Boolean(selectedSupplierId);
  const hasValidForwarder = !sendToForwarder || Boolean(selectedForwarderId);
  const hasAtLeastOneRecipient = isPermissionsMode || sendToSupplier || sendToForwarder;
  const canProceed =
    hasAtLeastOneRecipient &&
    hasValidSupplier &&
    hasValidForwarder &&
    !editingWarehouse &&
    !isSubmitting;

  const effectiveSupplierPerms =
    !isPermissionsMode && !isException && !isAlreadyConfigured
      ? defaultPermissions.supplier
      : !isPermissionsMode && effectiveApplyToAllDefaults && !isException
        ? defaultPermissions.supplier
        : supplierPerms;
  const effectiveForwarderPerms =
    !isPermissionsMode && !isException && !isAlreadyConfigured
      ? defaultPermissions.forwarder
      : !isPermissionsMode && effectiveApplyToAllDefaults && !isException
        ? defaultPermissions.forwarder
        : forwarderPerms;

  const supplierEnabledLabels = getEnabledSectionLabels(effectiveSupplierPerms);
  const forwarderEnabledLabels = getEnabledSectionLabels(effectiveForwarderPerms);
  const supplierEnabledCount = countEnabledSections(effectiveSupplierPerms);
  const forwarderEnabledCount = countEnabledSections(effectiveForwarderPerms);
  const supplierAllEnabled = supplierEnabledCount === SHAREABLE_SECTIONS.length;
  const forwarderAllEnabled = forwarderEnabledCount === SHAREABLE_SECTIONS.length;
  const totalEnabledCount =
    (isPermissionsMode || sendToSupplier ? supplierEnabledCount : 0) +
    (sendToForwarder ? forwarderEnabledCount : 0);

  // Draining/rolling badge values for each tab
  const supplierBadgeCount = !isPermissionsMode && sendToSupplier && !selectedSupplierId ? 1 : 0;
  const supplierDone = isPermissionsMode
    ? Boolean(selectedSupplier)
    : sendToSupplier && Boolean(selectedSupplierId);

  const forwarderBadgeCount =
    !isPermissionsMode &&
    ((!forwarderTouched && !selectedForwarderId) || (sendToForwarder && !selectedForwarderId))
      ? 1
      : 0;
  const forwarderDone = sendToForwarder && Boolean(selectedForwarderId);

  const permissionsBadgeCount = totalEnabledCount;

  const handleSelectSupplier = (id: string) => {
    setSendToSupplier(true);
    setSelectedSupplierId(id);
    setSubmitError(null);
    if (!isPermissionsMode) {
      scheduleAutoAdvance('forwarder', 320);
    }
  };

  const handleSkipSupplier = () => {
    setSendToSupplier(false);
    setSelectedSupplierId('');
    setSubmitError(null);
    scheduleAutoAdvance('forwarder', 240);
  };

  const handleSelectForwarder = (id: string) => {
    setSendToForwarder(true);
    setSelectedForwarderId(id);
    setForwarderTouched(true);
    setSubmitError(null);
    scheduleAutoAdvance(showPermissionsTab ? 'permissions' : 'delivery', 320);
  };

  const handleSkipForwarder = () => {
    setSendToForwarder(false);
    setSelectedForwarderId('');
    setForwarderTouched(true);
    setSubmitError(null);
    scheduleAutoAdvance(showPermissionsTab ? 'permissions' : 'delivery', 240);
  };

  const toggleSupplierPerm = (key: ShareableSectionKey, value: boolean) => {
    setSupplierPerms((prev) => ({...prev, [key]: value}));
  };

  const toggleForwarderPerm = (key: ShareableSectionKey, value: boolean) => {
    setForwarderPerms((prev) => ({...prev, [key]: value}));
  };

  const handleToggleAllSupplier = (next: boolean) => {
    setSupplierPerms(next ? createFullPermissions() : createEmptyPermissions());
  };

  const handleToggleAllForwarder = (next: boolean) => {
    setForwarderPerms(next ? createFullPermissions() : createEmptyPermissions());
  };

  const handleToggleApplyToAll = async (next: boolean) => {
    if (isSubmitting || isSavingDefaults) return;
    setSubmitError(null);
    try {
      if (next) {
        const snapshotSupplier = clonePermissions(supplierPerms);
        const snapshotForwarder = clonePermissions(forwarderPerms);
        const hasAnySelected =
          countEnabledSections(snapshotSupplier) > 0 ||
          countEnabledSections(snapshotForwarder) > 0;
        if (!hasAnySelected) {
          switchTab('permissions', {bounce: true});
          setSubmitError(
            'Activez au moins une permission avant d’appliquer ce réglage à toutes les commandes.',
          );
          return;
        }
        await onSaveDefaultPermissions({
          applyToAll: true,
          supplier: snapshotSupplier,
          forwarder: snapshotForwarder,
        });
        setIsException(false);
        if (!isPermissionsMode && activeTab === 'permissions') {
          switchTab('delivery', {bounce: true});
        }
      } else {
        await onSaveDefaultPermissions({
          applyToAll: false,
          supplier: clonePermissions(defaultPermissions.supplier),
          forwarder: clonePermissions(defaultPermissions.forwarder),
        });
        setIsException(false);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Impossible d’enregistrer les réglages par défaut.',
      );
    }
  };

  const handleToggleException = (next: boolean) => {
    setSubmitError(null);
    if (next) {
      setSupplierPerms(
        clonePermissions(
          isAlreadyConfigured ? estimation.sharePermissions?.supplier : defaultPermissions.supplier,
        ),
      );
      setForwarderPerms(
        clonePermissions(
          isAlreadyConfigured
            ? estimation.sharePermissions?.forwarder
            : defaultPermissions.forwarder,
        ),
      );
      setIsException(true);
    } else {
      setIsException(false);
      setSupplierPerms(clonePermissions(defaultPermissions.supplier));
      setForwarderPerms(clonePermissions(defaultPermissions.forwarder));
    }
  };

  const executeConfirm = async () => {
    if (!canProceed) return;
    clearAutoAdvance();
    setSubmitError(null);
    const finalSupplierPerms = clonePermissions(effectiveSupplierPerms);
    const finalForwarderPerms = clonePermissions(effectiveForwarderPerms);
    const finalIsException = isPermissionsMode
      ? Boolean(estimation.sharePermissions?.isException || isException)
      : Boolean(isException);
    try {
      await onConfirm({
        estimationId: estimation.id,
        mode,
        sendToSupplier: isPermissionsMode ? Boolean(estimation.supplierId) : sendToSupplier,
        supplierId: sendToSupplier ? selectedSupplierId || null : null,
        sendToForwarder,
        forwarderId: sendToForwarder ? selectedForwarderId || null : null,
        destination,
        supplierPermissions: finalSupplierPerms,
        forwarderPermissions: finalForwarderPerms,
        isException: finalIsException,
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Une erreur est survenue lors de l’enregistrement.',
      );
    }
  };

  const title = isPermissionsMode
    ? 'Permissions et partage'
    : step === 'confirm'
      ? 'Confirmer l’envoi'
      : isResend
        ? 'Transférer à nouveau'
        : 'Transmettre la commande';

  const kicker = `${estimation.orderNumber || estimation.number} · ${
    estimation.client?.company || estimation.client?.name || 'Dossier'
  }`;

  const footerStatus: {text: string; done: boolean} = (() => {
    if (step === 'confirm') {
      return {text: 'Vérifiez le récapitulatif avant d’envoyer', done: true};
    }
    if (activeTab === 'supplier') {
      if (selectedSupplier && (sendToSupplier || isPermissionsMode)) {
        return {text: `${selectedSupplier.name} sélectionné`, done: true};
      }
      if (!sendToSupplier && !isPermissionsMode) {
        return {text: 'Envoi sans fournisseur', done: false};
      }
      return {text: 'Cliquez sur un fabricant pour continuer', done: false};
    }
    if (activeTab === 'forwarder') {
      if (sendToForwarder && selectedForwarder) {
        return {text: `${selectedForwarder.name} sélectionné`, done: true};
      }
      return {text: 'Optionnel · choisissez ou passez à la suite', done: false};
    }
    if (!hasAtLeastOneRecipient) {
      return {text: 'Choisissez au moins un destinataire', done: false};
    }
    if (!hasValidSupplier) {
      return {text: 'Fournisseur manquant (étape 1)', done: false};
    }
    if (!hasValidForwarder) {
      return {text: 'Transitaire manquant (étape 2)', done: false};
    }
    if (activeTab === 'permissions') {
      if (totalEnabledCount > 0) {
        return {
          text: isPermissionsMode
            ? `Modifications prêtes · ${totalEnabledCount} section${totalEnabledCount > 1 ? 's' : ''}`
            : `${totalEnabledCount} section${totalEnabledCount > 1 ? 's' : ''} activée${totalEnabledCount > 1 ? 's' : ''} · étape suivante : livraison`,
          done: true,
        };
      }
      return {
        text: isPermissionsMode
          ? 'Prêt · aucune section activée'
          : 'Aucune section activée · cliquez sur Suivant',
        done: false,
      };
    }
    if (editingWarehouse) {
      return {text: 'Enregistrez ou annulez la modification d’adresse', done: false};
    }
    const destLabel = destination === 'client' ? 'Livraison directe client' : resolvedWarehouseName;
    if (!isPermissionsMode && note.trim()) {
      return {text: `${destLabel} · note ajoutée`, done: true};
    }
    return {
      text: `${destLabel} · ${isPermissionsMode ? 'prêt' : 'prêt à envoyer'}`,
      done: true,
    };
  })();

  const supplierColSummary =
    isPermissionsMode || sendToSupplier
      ? `${supplierEnabledCount}/${SHAREABLE_SECTIONS.length}`
      : 'non inclus';
  const forwarderColSummary = sendToForwarder
    ? `${forwarderEnabledCount}/${SHAREABLE_SECTIONS.length}`
    : 'non inclus';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transmit-modal-title"
    >
      <div
        onClick={handleModalClose}
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[4px] dark:bg-black/78"
      />

      <section ref={cardRef} className="tm-card">
        <span ref={glowRef} className="tm__glow" aria-hidden="true" />
        <span className="obs-card__grain" aria-hidden="true" />

        {/* Header */}
        <header className="tm__head">
          <span className="tm__mark" aria-hidden="true">
            {isPermissionsMode || step === 'confirm' ? (
              <ShieldCheck className="h-[17px] w-[17px]" strokeWidth={1.9} />
            ) : (
              <Send className="h-[16px] w-[16px]" strokeWidth={1.9} />
            )}
          </span>
          <div className="tm__titles">
            <span className="tm__kicker">{kicker}</span>
            <h2 id="transmit-modal-title" className="tm__title">
              {title}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div
              title="Appliquer à toutes les commandes"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                if (!isSubmitting && !isSavingDefaults) {
                  void handleToggleApplyToAll(!applyToAll);
                }
              }}
              className={`flex cursor-pointer select-none items-center gap-2.5 rounded-full border border-[var(--line)] bg-slate-900/[0.025] py-1 pr-1.5 pl-3 transition-colors hover:bg-slate-900/[0.05] dark:bg-white/[0.04] dark:hover:bg-white/[0.07] ${
                isSubmitting || isSavingDefaults ? 'cursor-not-allowed opacity-50' : ''
              }`}
            >
              <span className="hidden text-[11.5px] font-medium whitespace-nowrap text-[var(--ink-soft)] sm:inline">
                Pour toutes les commandes
              </span>
              <span className="text-[11px] font-medium whitespace-nowrap text-[var(--ink-soft)] sm:hidden">
                Par défaut
              </span>
              <PermissionSwitch
                size="lg"
                checked={applyToAll}
                disabled={isSubmitting || isSavingDefaults}
                label="Appliquer à toutes les commandes"
                onChange={(next) => void handleToggleApplyToAll(next)}
              />
            </div>
            <button
              type="button"
              onClick={handleModalClose}
              disabled={isSubmitting}
              aria-label="Fermer"
              title="Fermer"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] disabled:opacity-40 dark:hover:bg-white/[0.07]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Segmented Glass Tabs (Permissions hidden when global defaults apply and no exception is active) */}
        <div className="tm-tabs-wrap">
          <div
            ref={tabsBoxRef}
            role="tablist"
            aria-label="Étapes de transmission"
            className={`tm-tabs ${step === 'confirm' ? 'tm-tabs--confirm' : ''}`}
          >
            <span ref={pillRef} className="tm-tabs__pill" aria-hidden="true">
              <span ref={shineRef} className="tm-tabs__shine" />
            </span>

            {visibleTabs.map((tab, idx) => {
              const isSelected = step === 'edit' && activeTab === tab.id;
              const badgeCount =
                tab.id === 'supplier'
                  ? supplierBadgeCount
                  : tab.id === 'forwarder'
                    ? forwarderBadgeCount
                    : tab.id === 'permissions'
                      ? permissionsBadgeCount
                      : 0;
              const isChecked =
                tab.id === 'supplier'
                  ? supplierDone
                  : tab.id === 'forwarder'
                    ? forwarderDone
                    : tab.id === 'delivery'
                      ? deliveryVisited
                      : false;

              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabBtnMapRef.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tm-tab-${tab.id}`}
                  aria-selected={isSelected}
                  aria-controls={`tm-panel-${tab.id}`}
                  tabIndex={isSelected || (step === 'confirm' && idx === 0) ? 0 : -1}
                  disabled={isSubmitting}
                  onClick={() => switchTab(tab.id, {bounce: true})}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      e.preventDefault();
                      const nextIdx =
                        (idx + (e.key === 'ArrowRight' ? 1 : visibleTabs.length - 1)) %
                        visibleTabs.length;
                      const nextTab = visibleTabs[nextIdx];
                      tabBtnMapRef.current[nextTab.id]?.focus();
                      switchTab(nextTab.id, {bounce: true});
                    }
                  }}
                  className="tm-tab"
                >
                  <span className="tm-tab__num" aria-hidden="true">
                    {tab.num}
                  </span>
                  <span className="tm-tab__label">{tab.label}</span>
                  <TabCounterIndicator count={badgeCount} checked={isChecked} />
                </button>
              );
            })}
          </div>
        </div>

        {/* Fixed-height scrolling stage (no modal resize between steps) */}
        <div ref={stageRef} className="tm-stage">
          {submitError && (
            <div
              role="alert"
              className="mb-3.5 flex items-start gap-2 rounded-xl border border-rose-300/70 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-[#ff7a8a]/35 dark:bg-[#ff7a8a]/12 dark:text-[#ffb3bc]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <div
            key={paneKey}
            ref={paneRef}
            role={step === 'edit' ? 'tabpanel' : undefined}
            id={step === 'edit' ? `tm-panel-${activeTab}` : 'tm-panel-confirm'}
            aria-labelledby={step === 'edit' ? `tm-tab-${activeTab}` : undefined}
          >
            {/* STEP 1 — FOURNISSEUR */}
            {step === 'edit' && activeTab === 'supplier' && (
              <div className="space-y-3">
                {isResend && estimation.returnReason && (
                  <div
                    data-tm-row
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-[#ff7a8a]/25 dark:bg-[#ff7a8a]/10 dark:text-[#ffb3bc]"
                  >
                    <span className="font-semibold text-rose-950 dark:text-[#ffd1d7]">
                      Motif du retour précédent :
                    </span>{' '}
                    {estimation.returnReason}
                  </div>
                )}

                <div data-tm-row className="flex items-center justify-between gap-2 pb-0.5">
                  <p className="text-xs text-[var(--muted)]">
                    {isPermissionsMode
                      ? 'Le fabricant assigné à cette commande.'
                      : 'Sélectionnez le fabricant — passage automatique à l’étape suivante.'}
                  </p>
                </div>

                {isPermissionsMode ? (
                  selectedSupplier ? (
                    <div data-tm-row className="tm-row tm-row--selected tm-row--static">
                      <PartnerAvatar
                        name={selectedSupplier.name}
                        contactName={selectedSupplier.contactName}
                        avatarUrl={selectedSupplier.avatarUrl}
                        size="md"
                        selected
                        tone="supplier"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="truncate text-[13.5px] font-semibold text-[var(--ink)]">
                            {selectedSupplier.name}
                          </span>
                          <span className="shrink-0 text-[11.5px] text-[var(--muted)]">
                            {selectedSupplier.city}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[var(--ink-soft)]">
                          {selectedSupplier.contactName} · Délai : {selectedSupplier.leadTimeDays}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-[#4fdc9f]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Assigné
                      </span>
                    </div>
                  ) : (
                    <p data-tm-row className="py-6 text-center text-xs text-[var(--muted)]">
                      Aucun fournisseur assigné sur cette commande.
                    </p>
                  )
                ) : (
                  <>
                    <PartnerPicker
                      items={supplierItems}
                      selectedId={sendToSupplier ? selectedSupplierId : ''}
                      listboxId="supplier-combobox-list"
                      groupLabel="Choisir un fournisseur"
                      emptyLabel={`Sélectionner un fournisseur (${suppliers.length})…`}
                      searchPlaceholder="Rechercher par nom, contact ou ville…"
                      tone="supplier"
                      onSelect={handleSelectSupplier}
                    />

                    <button
                      type="button"
                      data-tm-row
                      onClick={handleSkipSupplier}
                      className={`tm-row tm-row--skip group ${
                        !sendToSupplier ? 'tm-row--selected' : ''
                      }`}
                    >
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed border-[var(--line-strong)] text-[var(--muted)]">
                        <Factory className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium text-[var(--ink-soft)]">
                          Sans fournisseur
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
                          Transmettre uniquement à un transitaire
                        </p>
                      </div>
                      {!sendToSupplier ? (
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white dark:bg-[#4fdc9f] dark:text-[#071912]">
                          <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                        </span>
                      ) : (
                        <ChevronRight
                          className="h-4 w-4 text-[var(--faint)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--ink-soft)]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </>
                )}
              </div>
            )}

            {/* STEP 2 — TRANSITAIRE */}
            {step === 'edit' && activeTab === 'forwarder' && (
              <div className="space-y-3">
                <div data-tm-row className="flex items-center justify-between gap-2 pb-0.5">
                  <p className="text-xs text-[var(--muted)]">
                    Étape optionnelle — choisissez un transitaire ou continuez sans intermédiaire.
                  </p>
                </div>

                <PartnerPicker
                  items={forwarderItems}
                  selectedId={sendToForwarder ? selectedForwarderId : ''}
                  listboxId="forwarder-combobox-list"
                  groupLabel="Choisir un transitaire"
                  emptyLabel={`Sélectionner un transitaire (${forwarders.length})…`}
                  searchPlaceholder="Rechercher un transitaire…"
                  tone="forwarder"
                  onSelect={handleSelectForwarder}
                />

                <button
                  type="button"
                  data-tm-row
                  onClick={handleSkipForwarder}
                  className={`tm-row tm-row--skip group ${
                    forwarderTouched && !sendToForwarder ? 'tm-row--selected' : ''
                  }`}
                >
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-dashed border-[var(--line-strong)] text-[var(--muted)]">
                    <Truck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-[var(--ink-soft)]">
                      Aucun transitaire
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[var(--muted)]">
                      Passer directement aux permissions
                    </p>
                  </div>
                  {forwarderTouched && !sendToForwarder ? (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white dark:bg-[#4fdc9f] dark:text-[#071912]">
                      <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
                    </span>
                  ) : (
                    <ChevronRight
                      className="h-4 w-4 text-[var(--faint)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--ink-soft)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </div>
            )}

            {/* STEP 3 — PERMISSIONS (all 8 switches visible with zero scroll) */}
            {step === 'edit' && activeTab === 'permissions' && (
              <div className="space-y-2.5">
                {(!hasAtLeastOneRecipient || !hasValidSupplier || !hasValidForwarder) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3 py-1.5 text-[11.5px] text-amber-900 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/10 dark:text-[#f7c894]">
                    <span>
                      {!hasValidSupplier
                        ? 'Sélectionnez un fournisseur à l’étape 1 pour activer l’envoi.'
                        : !hasValidForwarder
                          ? 'Sélectionnez un transitaire à l’étape 2 ou continuez sans.'
                          : 'Choisissez au moins un destinataire (fournisseur ou transitaire).'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        switchTab(!hasValidSupplier ? 'supplier' : 'forwarder', {bounce: true})
                      }
                      className="font-semibold underline underline-offset-2 hover:opacity-80"
                    >
                      {!hasValidSupplier ? 'Choisir' : 'Étape 2'}
                    </button>
                  </div>
                )}

                <div data-tm-row>
                  {applyToAll && !hasConfiguredDefaults && (
                    <div className="mb-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-[11.5px] text-amber-900 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/[0.1] dark:text-[#f7c894]">
                      Les réglages par défaut enregistrés sont vides : cette étape reste affichée tant qu’aucune permission par défaut n’est configurée.
                    </div>
                  )}
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--ink-soft)]">
                      {isException && effectiveApplyToAllDefaults
                        ? 'Exception pour cette commande uniquement'
                        : 'Permissions par section'}
                    </p>
                    <p className="text-[11px] text-[var(--muted)]">
                      {isException && effectiveApplyToAllDefaults
                        ? 'Ne modifie pas les réglages par défaut'
                        : effectiveApplyToAllDefaults && isPermissionsMode
                          ? 'Défini comme réglages par défaut pour les nouvelles commandes'
                          : 'Désactivé par défaut · filtrage côté serveur'}
                    </p>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
                    <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[var(--line)] bg-slate-900/[0.025] dark:bg-white/[0.025]">
                          <th className="px-3.5 py-1.5 align-bottom font-semibold text-[var(--ink-soft)]">
                            Élément de la fiche
                          </th>
                          <th className="w-32 px-2 py-1.5 text-center font-semibold text-[var(--ink-soft)]">
                            <span className="block leading-tight">
                              Fournisseur{' '}
                              <span className="text-[10px] font-normal text-[var(--muted)] tabular-nums">
                                ({supplierColSummary})
                              </span>
                            </span>
                            <span className="mt-1 inline-flex items-center justify-center gap-1.5">
                              <PermissionSwitch
                                size="sm"
                                checked={supplierAllEnabled}
                                disabled={!isPermissionsMode && !sendToSupplier}
                                label="Tout activer pour le fournisseur"
                                onChange={handleToggleAllSupplier}
                              />
                              <span className="text-[10px] font-medium text-[var(--muted)] whitespace-nowrap">
                                Tout activer
                              </span>
                            </span>
                          </th>
                          <th className="w-32 px-2 py-1.5 text-center font-semibold text-[var(--ink-soft)]">
                            <span className="block leading-tight">
                              Transitaire{' '}
                              <span className="text-[10px] font-normal text-[var(--muted)] tabular-nums">
                                ({forwarderColSummary})
                              </span>
                            </span>
                            <span className="mt-1 inline-flex items-center justify-center gap-1.5">
                              <PermissionSwitch
                                size="sm"
                                checked={forwarderAllEnabled}
                                disabled={!sendToForwarder}
                                label="Tout activer pour le transitaire"
                                onChange={handleToggleAllForwarder}
                              />
                              <span className="text-[10px] font-medium text-[var(--muted)] whitespace-nowrap">
                                Tout activer
                              </span>
                            </span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {SHAREABLE_SECTIONS.map((section) => (
                          <tr
                            key={section.key}
                            className="transition-colors hover:bg-slate-900/[0.015] dark:hover:bg-white/[0.018]"
                          >
                            <td className="px-3.5 py-[5px]">
                              <p className="text-[12px] leading-[1.24] font-medium text-[var(--ink)]">
                                {section.label}
                              </p>
                              {section.note && (
                                <p className="mt-[1px] text-[10px] leading-[1.2] text-[var(--muted)]">
                                  {section.note}
                                </p>
                              )}
                            </td>
                            <td className="px-2 py-[5px] text-center">
                              <PermissionSwitch
                                checked={supplierPerms[section.key]}
                                disabled={!isPermissionsMode && !sendToSupplier}
                                label={`${section.shortLabel} pour le fournisseur`}
                                onChange={(val) => toggleSupplierPerm(section.key, val)}
                              />
                            </td>
                            <td className="px-2 py-[5px] text-center">
                              <PermissionSwitch
                                checked={forwarderPerms[section.key]}
                                disabled={!sendToForwarder}
                                label={`${section.shortLabel} pour le transitaire`}
                                onChange={(val) => toggleForwarderPerm(section.key, val)}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {((supplierPerms.purchasePriceHT && !supplierPerms.products) ||
                    (forwarderPerms.purchasePriceHT && !forwarderPerms.products)) && (
                    <p className="mt-1 text-[10.5px] text-[var(--muted)]">
                      Note : sans la ligne « Produits », seul le total d’achat HT est affiché au
                      destinataire autorisé.
                    </p>
                  )}

                  {isPermissionsMode && estimation.sharePermissions?.updatedAt && (
                    <p className="mt-1 text-[10.5px] text-[var(--muted)]">
                      Dernière mise à jour par{' '}
                      {estimation.sharePermissions?.updatedBy || 'Équipe PixiaTech'}. Les changements
                      s’appliquent immédiatement.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4 — LIVRAISON & MESSAGE */}
            {step === 'edit' && activeTab === 'delivery' && (
              <div className="space-y-5">
                {(!hasAtLeastOneRecipient || !hasValidSupplier || !hasValidForwarder) && (
                  <div
                    data-tm-row
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-900 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/10 dark:text-[#f7c894]"
                  >
                    <span>
                      {!hasValidSupplier
                        ? 'Sélectionnez un fournisseur à l’étape 1 pour activer l’envoi.'
                        : !hasValidForwarder
                          ? 'Sélectionnez un transitaire à l’étape 2 ou continuez sans.'
                          : 'Choisissez au moins un destinataire (fournisseur ou transitaire).'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        switchTab(!hasValidSupplier ? 'supplier' : 'forwarder', {bounce: true})
                      }
                      className="font-semibold underline underline-offset-2 hover:opacity-80"
                    >
                      {!hasValidSupplier ? 'Choisir' : 'Étape 2'}
                    </button>
                  </div>
                )}

                {/* Quiet inline recipient summary */}
                <div
                  data-tm-row
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]"
                >
                  <button
                    type="button"
                    onClick={() => switchTab('supplier', {bounce: true})}
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--ink)]"
                  >
                    <Factory className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
                    <span className="font-medium text-[var(--ink-soft)]">
                      {selectedSupplier && (sendToSupplier || isPermissionsMode)
                        ? selectedSupplier.name
                        : !sendToSupplier && !isPermissionsMode
                          ? 'Sans fournisseur'
                          : 'Aucun fournisseur'}
                    </span>
                  </button>
                  <span aria-hidden="true" className="text-[var(--faint)]">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => switchTab('forwarder', {bounce: true})}
                    className="inline-flex items-center gap-1.5 transition-colors hover:text-[var(--ink)]"
                  >
                    <Truck className="h-3.5 w-3.5 text-[var(--faint)]" aria-hidden="true" />
                    <span className="font-medium text-[var(--ink-soft)]">
                      {sendToForwarder && selectedForwarder
                        ? selectedForwarder.name
                        : 'Aucun transitaire'}
                    </span>
                  </button>
                </div>

                {/* Delivery destination */}
                <div data-tm-row>
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--ink-soft)]">
                      Destination de la livraison
                    </p>
                    {onUpdateWarehouse && !editingWarehouse && (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={openWarehouseEditor}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] transition-opacity hover:underline disabled:opacity-40"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        Modifier l’adresse PixiaTech
                      </button>
                    )}
                  </div>

                  {editingWarehouse ? (
                    <div
                      className="rounded-xl border border-[var(--line-strong)] bg-slate-900/[0.025] p-3.5 dark:bg-white/[0.03]"
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingWarehouse(false);
                        } else if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
                          e.preventDefault();
                          saveWarehouseDraft();
                        }
                      }}
                    >
                      <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
                        <div>
                          <label
                            htmlFor="tm-warehouse-name"
                            className="mb-1 block text-[10.5px] font-medium text-[var(--muted)]"
                          >
                            Nom de l’entrepôt
                          </label>
                          <input
                            id="tm-warehouse-name"
                            type="text"
                            maxLength={120}
                            autoFocus
                            value={draftWarehouseName}
                            onChange={(e) => setDraftWarehouseName(e.target.value)}
                            placeholder="Entrepôt PixiaTech · Pantin"
                            className="obs-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="tm-warehouse-address"
                            className="mb-1 block text-[10.5px] font-medium text-[var(--muted)]"
                          >
                            Adresse complète
                          </label>
                          <input
                            id="tm-warehouse-address"
                            type="text"
                            maxLength={300}
                            value={draftWarehouseAddress}
                            onChange={(e) => setDraftWarehouseAddress(e.target.value)}
                            placeholder={DEFAULT_WAREHOUSE_ADDRESS}
                            className="obs-input w-full rounded-lg px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[10.5px] text-[var(--muted)]">
                          Enregistrée globalement dans les paramètres PixiaTech.
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingWarehouse(false)}
                            className="obs-btn rounded-full px-3 py-1 text-[11px] font-medium"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            disabled={!draftWarehouseAddress.trim()}
                            onClick={saveWarehouseDraft}
                            className="obs-btn-primary rounded-full px-3 py-1 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Enregistrer
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div
                        className="grid gap-3 sm:grid-cols-2"
                        role="radiogroup"
                        aria-label="Destination de la livraison"
                      >
                        <button
                          type="button"
                          role="radio"
                          aria-checked={destination === 'warehouse'}
                          onClick={() => {
                            setDestination('warehouse');
                            setDeliveryVisited(true);
                          }}
                          className={`tm-choice flex items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition-all ${
                            destination === 'warehouse'
                              ? 'border-[var(--accent)] bg-[var(--accent)]/[0.08] ring-1 ring-[var(--accent)]/30'
                              : IDLE_COMBO_CLASSES
                          }`}
                        >
                          <Building2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              destination === 'warehouse'
                                ? 'text-[var(--accent)]'
                                : 'text-[var(--muted)]'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 text-xs">
                            <p className="truncate font-semibold text-[var(--ink)]">
                              {resolvedWarehouseName}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                              {resolvedWarehouse}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          role="radio"
                          aria-checked={destination === 'client'}
                          onClick={() => {
                            setDestination('client');
                            setDeliveryVisited(true);
                          }}
                          className={`tm-choice flex items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition-all ${
                            destination === 'client'
                              ? 'border-[var(--accent)] bg-[var(--accent)]/[0.08] ring-1 ring-[var(--accent)]/30'
                              : IDLE_COMBO_CLASSES
                          }`}
                        >
                          <MapPin
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              destination === 'client' ? 'text-[var(--accent)]' : 'text-[var(--muted)]'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 text-xs">
                            <p className="font-semibold text-[var(--ink)]">Client</p>
                            <p className="mt-0.5 truncate text-[11px] text-[var(--muted)]">
                              {clientAddress || 'Adresse client non renseignée'}
                            </p>
                          </div>
                        </button>
                      </div>
                      <p className="mt-2 text-[11px] text-[var(--muted)]">
                        {destination === 'client'
                          ? 'Visible uniquement si le switch « Adresse de livraison » est activé. Le nom et les coordonnées restent masqués tant que leur switch est désactivé.'
                          : 'L’adresse de l’entrepôt est transmise à la place de l’adresse client si le switch « Adresse de livraison » est activé.'}
                      </p>
                    </>
                  )}
                </div>

                {/* Supplier instructions (transmit mode only) */}
                {!isPermissionsMode ? (
                  <div data-tm-row>
                    <label
                      htmlFor="transmit-note"
                      className="mb-2 block text-xs font-semibold text-[var(--ink-soft)]"
                    >
                      Note ou instructions pour le fournisseur
                    </label>
                    <textarea
                      id="transmit-note"
                      rows={4}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Précisions techniques, contrainte de délai, calibration, accès livraison…"
                      className="obs-input w-full resize-none rounded-xl px-3.5 py-2.5 text-xs leading-relaxed"
                    />
                    <p className="mt-1.5 text-[11px] text-[var(--muted)]">
                      Visible uniquement si le switch « Instructions fournisseur » est activé.
                    </p>
                  </div>
                ) : (
                  estimation.sharePermissions?.updatedAt && (
                    <p data-tm-row className="text-[11px] text-[var(--muted)]">
                      Dernière mise à jour par{' '}
                      {estimation.sharePermissions?.updatedBy || 'Administrateur'}. Les changements
                      s’appliquent immédiatement.
                    </p>
                  )
                )}
              </div>
            )}

            {/* CONFIRMATION VIEW (same fixed window size, zero resize) */}
            {step === 'confirm' && (
              <div className="space-y-3">
                <div
                  data-tm-row
                  className="flex items-start gap-2.5 rounded-xl border border-[var(--line-strong)] bg-slate-900/[0.025] px-3.5 py-2.5 text-xs text-[var(--ink-soft)] dark:bg-white/[0.03]"
                >
                  <ShieldCheck
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-medium text-[var(--ink)]">
                      Vérifiez ce que chaque destinataire recevra avant de confirmer.
                    </p>
                    <p className="mt-0.5 text-[var(--muted)]">
                      La fiche unique est filtrée côté serveur : les éléments décochés ainsi que la
                      facturation, les prix de vente, la marge et les notes internes ne sont jamais
                      envoyés.
                    </p>
                  </div>
                </div>

                <div
                  data-tm-row
                  className="rounded-xl border border-[var(--line)] bg-slate-900/[0.015] px-3.5 py-2.5 dark:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)]">
                    <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                    <span>
                      Destination :{' '}
                      {destination === 'client'
                        ? 'Client (livraison directe)'
                        : resolvedWarehouseName}
                    </span>
                  </div>
                  <p className="mt-0.5 pl-5 text-xs text-[var(--muted)]">
                    {destination === 'client'
                      ? clientAddress || 'Aucune adresse client renseignée sur le dossier.'
                      : resolvedWarehouse}
                  </p>
                </div>

                <div
                  data-tm-row
                  className={`grid gap-3 ${
                    sendToSupplier && selectedSupplier && sendToForwarder && selectedForwarder
                      ? 'sm:grid-cols-2'
                      : ''
                  }`}
                >
                  {sendToSupplier && selectedSupplier && (
                    <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.015] p-3.5 dark:bg-white/[0.02]">
                      <div className="flex items-center gap-2.5">
                        <PartnerAvatar
                          name={selectedSupplier.name}
                          contactName={selectedSupplier.contactName}
                          avatarUrl={selectedSupplier.avatarUrl}
                          size="sm"
                          selected
                          tone="supplier"
                        />
                        <div className="min-w-0">
                          <h3 className="truncate text-xs font-semibold text-[var(--ink)]">
                            {selectedSupplier.name}
                          </h3>
                          <p className="text-[10.5px] text-[var(--muted)]">Fournisseur verra :</p>
                        </div>
                      </div>
                      {supplierEnabledLabels.length > 0 ? (
                        <ul className="mt-2.5 space-y-1 text-[11.5px] leading-snug text-[var(--ink-soft)]">
                          {supplierEnabledLabels.map((label) => (
                            <li key={label} className="flex items-start gap-2">
                              <CheckCircle2
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-[#4fdc9f]"
                                aria-hidden="true"
                              />
                              <span>{label}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2.5 text-xs text-amber-700 dark:text-[#f3ad66]">
                          Aucune section cochée — seule la référence de commande sera visible.
                        </p>
                      )}
                      {supplierSharedNotes.length > 0 && (
                        <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                          <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-300">
                            <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                            Informations techniques du client ({supplierSharedNotes.length})
                          </p>
                          <ul className="space-y-1.5">
                            {supplierSharedNotes.map((item) => {
                              const val = formatSharedQuestionValue(item);
                              return (
                                <li
                                  key={`sup-${item.questionId}`}
                                  className="rounded-lg border border-orange-500/25 bg-orange-500/[0.06] px-2.5 py-1.5 text-[11px] leading-snug"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="font-semibold text-[var(--ink)]">
                                      {item.label}
                                      {val ? ` : ${val}` : ''}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <span
                                        className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                          item.checked
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                                        }`}
                                      >
                                        {item.checked ? 'Cochée' : 'Non cochée'}
                                      </span>
                                      {item.shareWithForwarder && (
                                        <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[9.5px] font-medium text-sky-700 dark:text-sky-300">
                                          + Transitaire
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  {item.note && (
                                    <p className="mt-0.5 whitespace-pre-wrap text-[var(--ink-soft)]">
                                      Note : {item.note}
                                    </p>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {sendToForwarder && selectedForwarder && (
                    <div className="rounded-xl border border-[var(--line)] bg-slate-900/[0.015] p-3.5 dark:bg-white/[0.02]">
                      <div className="flex items-center gap-2.5">
                        <PartnerAvatar
                          name={selectedForwarder.name}
                          contactName={selectedForwarder.contactName}
                          avatarUrl={selectedForwarder.avatarUrl}
                          size="sm"
                          selected
                          tone="forwarder"
                        />
                        <div className="min-w-0">
                          <h3 className="truncate text-xs font-semibold text-[var(--ink)]">
                            {selectedForwarder.name}
                          </h3>
                          <p className="text-[10.5px] text-[var(--muted)]">Transitaire verra :</p>
                        </div>
                      </div>
                      {forwarderEnabledLabels.length > 0 ? (
                        <ul className="mt-2.5 space-y-1 text-[11.5px] leading-snug text-[var(--ink-soft)]">
                          {forwarderEnabledLabels.map((label) => (
                            <li key={label} className="flex items-start gap-2">
                              <CheckCircle2
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-[#4fdc9f]"
                                aria-hidden="true"
                              />
                              <span>{label}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2.5 text-xs text-amber-700 dark:text-[#f3ad66]">
                          Aucune section cochée — seule la référence de commande et les deux
                          boutons d’étape seront visibles.
                        </p>
                      )}
                      {forwarderSharedNotes.length > 0 && (
                        <div className="mt-3 border-t border-[var(--line)] pt-2.5">
                          <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
                            <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                            Informations techniques du client ({forwarderSharedNotes.length})
                          </p>
                          <ul className="space-y-1.5">
                            {forwarderSharedNotes.map((item) => {
                              const val = formatSharedQuestionValue(item);
                              return (
                                <li
                                  key={`fwd-${item.questionId}`}
                                  className="rounded-lg border border-sky-500/25 bg-sky-500/[0.06] px-2.5 py-1.5 text-[11px] leading-snug"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span className="font-semibold text-[var(--ink)]">
                                      {item.label}
                                      {val ? ` : ${val}` : ''}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <span
                                        className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                          item.checked
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                                        }`}
                                      >
                                        {item.checked ? 'Cochée' : 'Non cochée'}
                                      </span>
                                      {item.shareWithSupplier && (
                                        <span className="rounded-full bg-orange-500/15 px-1.5 py-0.5 text-[9.5px] font-medium text-orange-700 dark:text-orange-300">
                                          + Fournisseur
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  {item.note && (
                                    <p className="mt-0.5 whitespace-pre-wrap text-[var(--ink-soft)]">
                                      Note : {item.note}
                                    </p>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {emptySharedWarnings.length > 0 && (
                  <div
                    data-tm-row
                    role="alert"
                    className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-[11.5px] leading-snug text-amber-800 dark:text-amber-200"
                  >
                    <p className="font-semibold">
                      {emptySharedWarnings.length} question
                      {emptySharedWarnings.length > 1 ? 's' : ''} cochée
                      {emptySharedWarnings.length > 1 ? 's' : ''} pour le partage mais vide
                      {emptySharedWarnings.length > 1 ? 's' : ''} (ne seront pas transmises) :
                    </p>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5">
                      {emptySharedWarnings.map((item) => (
                        <li key={`warn-${item.questionId}`}>
                          {item.label}{' '}
                          <span className="opacity-80">
                            ({formatQuestionNoteDestination(item.shareWithSupplier, item.shareWithForwarder)})
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1 text-[10.5px] opacity-85">
                      Cochez la question, saisissez une valeur ou ajoutez une note avant de transmettre pour l’inclure.
                    </p>
                  </div>
                )}

                {supplierSharedNotes.length === 0 && forwarderSharedNotes.length === 0 ? (
                  <p data-tm-row className="text-[11px] text-[var(--muted)]">
                    Aucune réponse du questionnaire n’est prête pour le partage externe (les autres questions, notes internes et notes de section restent strictement internes).
                  </p>
                ) : (
                  <p data-tm-row className="text-[11px] text-[var(--muted)]">
                    Seules les réponses cochées pour le partage ci-dessus sont transmises. Les autres questions, notes internes et notes de section restent strictement internes.
                  </p>
                )}

                <p data-tm-row className="text-[11px] text-[var(--muted)]">
                  La commande passe en statut{' '}
                  <span className="font-medium text-[var(--ink-soft)]">En préparation</span>
                  {sendToSupplier
                    ? ' et une notification est ajoutée dans la messagerie du dossier'
                    : ''}
                  .{' '}
                  {isException
                    ? 'Ces permissions d’exception sont enregistrées uniquement pour cette commande.'
                    : 'Les permissions globales définies dans Paramètres → Permissions sont appliquées automatiquement.'}
                </p>
              </div>
            )}

            {/* Inline per-order Exception permissions table (keeps transmit modal strictly 3 tabs) */}
            {!isPermissionsMode && step === 'edit' && isException && (
              <div className="mt-5 border-t border-[var(--line)] pt-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--ink)]">
                    Exception pour cette commande uniquement
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">
                    Prérempli depuis Paramètres · Ne modifie pas les réglages globaux
                  </p>
                </div>
                <div className="overflow-x-auto rounded-xl border border-[var(--line)]">
                  <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--line)] bg-slate-900/[0.025] dark:bg-white/[0.025]">
                        <th className="px-3.5 py-2 align-bottom font-semibold text-[var(--ink-soft)]">
                          Élément de la fiche
                        </th>
                        <th className="w-32 px-2 py-2 text-center font-semibold text-[var(--ink-soft)]">
                          <span className="block leading-tight">
                            Fournisseur{' '}
                            <span className="text-[10px] font-normal text-[var(--muted)] tabular-nums">
                              ({supplierColSummary})
                            </span>
                          </span>
                          <span className="mt-1 inline-flex items-center justify-center gap-1">
                            <PermissionSwitch
                              size="sm"
                              checked={supplierAllEnabled}
                              disabled={!sendToSupplier}
                              label="Tout activer pour le fournisseur"
                              onChange={handleToggleAllSupplier}
                            />
                            <span className="text-[10px] font-medium text-[var(--muted)]">Tout</span>
                          </span>
                        </th>
                        <th className="w-32 px-2 py-2 text-center font-semibold text-[var(--ink-soft)]">
                          <span className="block leading-tight">
                            Transitaire{' '}
                            <span className="text-[10px] font-normal text-[var(--muted)] tabular-nums">
                              ({forwarderColSummary})
                            </span>
                          </span>
                          <span className="mt-1 inline-flex items-center justify-center gap-1">
                            <PermissionSwitch
                              size="sm"
                              checked={forwarderAllEnabled}
                              disabled={!sendToForwarder}
                              label="Tout activer pour le transitaire"
                              onChange={handleToggleAllForwarder}
                            />
                            <span className="text-[10px] font-medium text-[var(--muted)]">Tout</span>
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {SHAREABLE_SECTIONS.map((section) => (
                        <tr key={section.key}>
                          <td className="px-3.5 py-[6px]">
                            <p className="text-[12px] leading-snug font-medium text-[var(--ink)]">
                              {section.label}
                            </p>
                          </td>
                          <td className="px-2 py-[6px] text-center">
                            <PermissionSwitch
                              checked={supplierPerms[section.key]}
                              disabled={!sendToSupplier}
                              label={`${section.shortLabel} pour le fournisseur`}
                              onChange={(val) => toggleSupplierPerm(section.key, val)}
                            />
                          </td>
                          <td className="px-2 py-[6px] text-center">
                            <PermissionSwitch
                              checked={forwarderPerms[section.key]}
                              disabled={!sendToForwarder}
                              label={`${section.shortLabel} pour le transitaire`}
                              onChange={(val) => toggleForwarderPerm(section.key, val)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer with exception toggle + status readout + contextual actions */}
        <footer className="tm-foot">
          {!isPermissionsMode && step === 'edit' ? (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              <div
                title="Faire une exception pour cette commande"
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  if (!isSubmitting) {
                    handleToggleException(!isException);
                  }
                }}
                className={`-my-1 flex shrink-0 cursor-pointer select-none items-center gap-2.5 rounded-full px-1.5 py-1 transition-colors hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05] ${
                  isSubmitting ? 'cursor-not-allowed opacity-50' : ''
                }`}
              >
                <PermissionSwitch
                  size="lg"
                  checked={isException}
                  disabled={isSubmitting}
                  label="Faire une exception pour cette commande"
                  onChange={handleToggleException}
                />
                <span className="text-[12px] font-medium whitespace-nowrap text-[var(--ink-soft)]">
                  Exception
                </span>
              </div>
              {(!hasAtLeastOneRecipient || !hasValidSupplier || !hasValidForwarder) && (
                <span className="truncate text-[11px] text-amber-700 dark:text-[#f3ad66]">
                  {!hasAtLeastOneRecipient
                    ? 'Destinataire requis'
                    : !hasValidSupplier
                      ? 'Fournisseur manquant'
                      : 'Transitaire manquant'}
                </span>
              )}
            </div>
          ) : (
            <FooterStatusLine text={footerStatus.text} done={footerStatus.done} />
          )}

          <div className="flex shrink-0 items-center gap-2">
            {step === 'confirm' ? (
              <>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={backFromConfirm}
                  className="obs-btn inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap disabled:opacity-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Modifier
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={executeConfirm}
                  className="obs-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  Confirmer
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    clearAutoAdvance();
                    onClose();
                  }}
                  className="obs-btn shrink-0 rounded-full px-4 py-2 text-xs font-medium whitespace-nowrap disabled:opacity-50"
                >
                  Annuler
                </button>

                {isPermissionsMode ? (
                  <button
                    type="button"
                    disabled={!canProceed}
                    onClick={executeConfirm}
                    className="obs-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isSubmitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    Enregistrer les permissions
                  </button>
                ) : activeTab === 'supplier' ? (
                  <button
                    type="button"
                    onClick={() => switchTab('forwarder', {bounce: true})}
                    className="obs-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    Suivant
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : activeTab === 'forwarder' ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!sendToForwarder) setForwarderTouched(true);
                      switchTab(showPermissionsTab ? 'permissions' : 'delivery', {bounce: true});
                    }}
                    className="obs-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    {sendToForwarder && selectedForwarder ? 'Suivant' : 'Passer'}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : activeTab === 'permissions' ? (
                  <button
                    type="button"
                    onClick={() => switchTab('delivery', {bounce: true})}
                    className="obs-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    Suivant
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canProceed}
                    onClick={goToConfirm}
                    className="obs-btn-primary inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Envoyer la commande
                  </button>
                )}
              </>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
}

export function TransmitModal(props: TransmitModalProps) {
  if (!props.estimation) return null;
  return (
    <TransmitModalContent
      key={`${props.estimation.id}:${props.mode ?? 'transmit'}`}
      {...props}
      estimation={props.estimation}
    />
  );
}
