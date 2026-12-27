'use client';

import gsap from 'gsap';
import {
  ArrowRight,
  Clock,
  GitCommitHorizontal,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {ACTORS} from '@/lib/estimation-new/catalog';
import {
  STATUS_LABELS,
  STATUS_TEXT_CLASSES,
  type ActorProfile,
  type ActorRole,
  type Estimation,
  type EstimationStatus,
  type HistoryActionType,
  type HistoryEntry,
  type HistoryFieldChange,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import {formatDateShort, formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {hasVisibleSection, isExternalPartnerRole} from '@/lib/estimation-new/utils/permissionsApi';
import {getDisplayPrimaryRef} from '@/lib/estimation-new/shared/orderRules';
import {SectionHelpButton} from './HelpTooltip';
import {SlideOver} from './SlideOver';
import {UserAvatar} from './UserAvatar';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const SVG_NS = 'http://www.w3.org/2000/svg';
const BRANCH_TIME = 0.66;
const STAGGER_BASE = 0.08;
const BOUNCE = 1.6;
const ELBOW = 8;

const STATUS_DOT_VARS: Record<EstimationStatus, string> = {
  en_attente: 'var(--st-en_attente)',
  en_attente_validation_admin: '#e11d48',
  traite: 'var(--st-traite)',
  loue: 'var(--st-loue)',
  termine: 'var(--st-termine)',
  retourne: 'var(--st-retourne)',
  fournisseur: 'var(--st-fournisseur)',
  en_livraison: 'var(--st-en_livraison)',
  livre: 'var(--st-livre)',
  reception_confirmee: 'var(--st-reception_confirmee)',
  livraison_client: 'var(--st-livraison_client)',
  archive: 'var(--st-archive)',
  corbeille: 'var(--st-corbeille)',
};

const ACTOR_AVATAR_BY_NAME: Record<string, string> = Object.values(ACTORS).reduce<
  Record<string, string>
>((acc, actor) => {
  if (actor.avatarUrl && !acc[actor.name]) {
    acc[actor.name] = actor.avatarUrl;
  }
  return acc;
}, {});

function resolveActorAvatar(author: ActorProfile): string | undefined {
  return author.avatarUrl || ACTOR_AVATAR_BY_NAME[author.name];
}

interface HistoryDrawerProps {
  estimation: Estimation | null;
  role: UserRole;
  onClose: () => void;
}

export const ACTION_TONE: Record<HistoryActionType, string> = {
  creation: 'text-slate-700 bg-slate-900/[0.06] dark:text-[#d4d2df] dark:bg-white/[0.07]',
  validation: 'text-blue-700 bg-blue-600/10 dark:text-[#84a9ff] dark:bg-[#84a9ff]/15',
  modification: 'text-slate-700 bg-slate-900/[0.06] dark:text-[#d4d2df] dark:bg-white/[0.07]',
  version: 'text-indigo-700 bg-indigo-600/10 dark:text-[#a5b4fc] dark:bg-[#a5b4fc]/15',
  facture: 'text-amber-800 bg-amber-500/12 dark:text-[#f3ad66] dark:bg-[#f3ad66]/15',
  paiement: 'text-emerald-700 bg-emerald-600/10 dark:text-[#4fdc9f] dark:bg-[#4fdc9f]/15',
  remboursement: 'text-violet-700 bg-violet-600/10 dark:text-[#c59bff] dark:bg-[#c59bff]/15',
  compte: 'text-teal-700 bg-teal-600/10 dark:text-[#52e0c4] dark:bg-[#52e0c4]/15',
  expiration: 'text-slate-700 bg-slate-500/12 dark:text-[#a4a2b2] dark:bg-white/[0.08]',
  transmission: 'text-violet-700 bg-violet-600/10 dark:text-[#c59bff] dark:bg-[#c59bff]/15',
  permissions: 'text-indigo-700 bg-indigo-600/10 dark:text-[#a5b4fc] dark:bg-[#a5b4fc]/15',
  consultation: 'text-slate-700 bg-slate-900/[0.06] dark:text-[#c4c2d4] dark:bg-white/[0.08]',
  retour: 'text-rose-700 bg-rose-600/10 dark:text-[#ff7a8a] dark:bg-[#ff7a8a]/15',
  expedition: 'text-sky-700 bg-sky-600/10 dark:text-[#6ecbff] dark:bg-[#6ecbff]/15',
  enlevement: 'text-cyan-800 bg-cyan-600/10 dark:text-[#5eead4] dark:bg-[#5eead4]/15',
  livraison: 'text-teal-700 bg-teal-600/10 dark:text-[#52e0c4] dark:bg-[#52e0c4]/15',
  reception: 'text-emerald-700 bg-emerald-600/10 dark:text-[#4fdc9f] dark:bg-[#4fdc9f]/15',
  location_activee: 'text-purple-700 bg-purple-600/10 dark:text-[#b99aff] dark:bg-[#b99aff]/15',
  location_terminee: 'text-emerald-700 bg-emerald-600/10 dark:text-[#4fdc9f] dark:bg-[#4fdc9f]/15',
  suivi: 'text-amber-800 bg-amber-500/12 dark:text-[#fbbf24] dark:bg-[#fbbf24]/15',
  message: 'text-cyan-800 bg-cyan-600/10 dark:text-[#22d3ee] dark:bg-[#22d3ee]/15',
  export: 'text-indigo-700 bg-indigo-600/10 dark:text-[#a5b4fc] dark:bg-[#a5b4fc]/15',
  archivage: 'text-yellow-800 bg-yellow-500/14 dark:text-[#fde047] dark:bg-[#fde047]/12',
  verrouillage: 'text-pink-700 bg-pink-600/10 dark:text-[#f472b6] dark:bg-[#f472b6]/15',
  restauration: 'text-blue-700 bg-blue-500/10 dark:text-[#93c5fd] dark:bg-[#93c5fd]/15',
  corbeille: 'text-rose-700 bg-rose-500/10 dark:text-[#fb7185] dark:bg-[#fb7185]/15',
  suppression: 'text-red-800 bg-red-600/12 dark:text-[#f87171] dark:bg-[#f87171]/18',
  appel: 'text-sky-800 bg-sky-500/12 dark:text-[#6ecbff] dark:bg-[#6ecbff]/15',
  alerte_risque: 'text-rose-800 bg-rose-500/16 ring-1 ring-inset ring-rose-600/35 dark:text-[#ffb3bc] dark:bg-[#ff7a8a]/20',
  validation_admin: 'text-amber-800 bg-amber-500/14 ring-1 ring-inset ring-amber-600/30 dark:text-[#f7c894] dark:bg-[#f3ad66]/18',
};

export const AVATAR_TONE: Record<ActorRole, string> = {
  admin: 'bg-gradient-to-br from-[#f2f4ff] to-[#c9d6ff] text-[#090b10]',
  commercial: 'bg-gradient-to-br from-[#9bb8ff] to-[#6388f5] text-[#090b10]',
  entrepot: 'bg-gradient-to-br from-[#8ef0d0] to-[#34c79a] text-[#090b10]',
  fournisseur: 'bg-gradient-to-br from-[#ffd5b0] to-[#f39a6b] text-[#090b10]',
  transitaire: 'bg-gradient-to-br from-[#d4f7ff] to-[#4ec8e0] text-[#090b10]',
  client: 'bg-gradient-to-br from-[#e2d4ff] to-[#b594ff] text-[#090b10]',
  system: 'bg-gradient-to-br from-[#d5d8e2] to-[#9aa0b4] text-[#090b10]',
};

const HT_AVATAR_ROLE_CLASS: Record<ActorRole, string> = {
  admin: 'ht-av--admin',
  commercial: 'ht-av--commercial',
  entrepot: 'ht-av--entrepot',
  fournisseur: 'ht-av--fournisseur',
  transitaire: 'ht-av--transitaire',
  client: 'ht-av--client',
  system: 'ht-av--system',
};

export type HistoryCategory =
  | 'all'
  | 'acces'
  | 'statuts'
  | 'paiements'
  | 'clients'
  | 'suivi'
  | 'editions'
  | 'messages'
  | 'appels'
  | 'suppressions';

export function matchesHistoryCategory(
  action: HistoryActionType,
  category: HistoryCategory,
): boolean {
  if (category === 'all') return true;
  if (category === 'acces') {
    return (
      action === 'permissions' ||
      action === 'consultation' ||
      action === 'transmission'
    );
  }
  if (category === 'paiements') {
    return action === 'facture' || action === 'paiement' || action === 'remboursement';
  }
  if (category === 'clients') {
    return action === 'compte' || action === 'expiration' || action === 'version';
  }
  if (category === 'statuts') {
    return (
      action === 'creation' ||
      action === 'validation' ||
      action === 'transmission' ||
      action === 'retour' ||
      action === 'location_activee' ||
      action === 'archivage' ||
      action === 'verrouillage' ||
      action === 'restauration' ||
      action === 'corbeille' ||
      action === 'expiration' ||
      action === 'alerte_risque' ||
      action === 'validation_admin'
    );
  }
  if (category === 'suivi') {
    return (
      action === 'suivi' ||
      action === 'expedition' ||
      action === 'enlevement' ||
      action === 'livraison' ||
      action === 'reception'
    );
  }
  if (category === 'editions') {
    return action === 'modification' || action === 'version' || action === 'export';
  }
  if (category === 'messages') {
    return action === 'message' || action === 'retour' || action === 'appel';
  }
  if (category === 'appels') {
    return action === 'appel';
  }
  if (category === 'suppressions') {
    return action === 'corbeille' || action === 'suppression';
  }
  return true;
}

function getVisibleChanges(
  entry: Pick<HistoryEntry, 'changes' | 'internalChanges'>,
  isSupplier: boolean,
): HistoryFieldChange[] {
  return [...(entry.changes ?? []), ...(!isSupplier ? (entry.internalChanges ?? []) : [])];
}

export function HistoryDiffList({
  changes,
  internalChanges,
  isSupplier,
  compact = false,
}: {
  changes?: HistoryFieldChange[];
  internalChanges?: HistoryFieldChange[];
  isSupplier: boolean;
  compact?: boolean;
}) {
  const visible = [...(changes ?? []), ...(!isSupplier ? (internalChanges ?? []) : [])];
  if (visible.length === 0) return null;

  return (
    <dl
      className={
        compact
          ? 'divide-y divide-[var(--line)] text-[11.5px]'
          : 'mt-2 divide-y divide-[var(--line)] border-t border-b border-[var(--line)] text-[11.5px]'
      }
    >
      {visible.map((ch, idx) => (
        <div
          key={`${ch.field}-${idx}`}
          className="grid grid-cols-1 gap-x-3 gap-y-0.5 py-1.5 first:pt-0.5 last:pb-0.5 sm:grid-cols-[minmax(110px,0.85fr)_minmax(0,1.6fr)]"
        >
          <dt className="truncate font-medium text-[var(--muted)]" title={ch.field}>
            {ch.field}
          </dt>
          <dd className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 break-words tabular-nums">
            <span className="text-[var(--faint)] line-through decoration-slate-400/50 dark:decoration-white/25">
              {ch.from}
            </span>
            <ArrowRight
              className="inline h-3 w-3 shrink-0 self-center text-[var(--faint)]"
              aria-hidden="true"
            />
            <span className="font-medium text-[var(--ink)]">{ch.to}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

const DRAWER_CATEGORIES: Array<{id: HistoryCategory; label: string}> = [
  {id: 'all', label: 'Tout'},
  {id: 'statuts', label: 'Statuts'},
  {id: 'paiements', label: 'Paiements'},
  {id: 'clients', label: 'Clients'},
  {id: 'suivi', label: 'Suivi'},
  {id: 'editions', label: 'Éditions'},
  {id: 'messages', label: 'Messages'},
];

export interface HistoryGroup<T extends {id: string}> {
  /** Stable across prepends to the same run by anchoring on the oldest entry in the run. */
  id: string;
  key: string;
  entries: T[];
}

/**
 * Collapses ONLY strictly adjacent entries sharing the same group key.
 * Flattening the returned groups always yields the exact original sequence
 * without reordering, moving, or dropping any timestamped event.
 */
export function groupConsecutiveHistory<T extends {id: string}>(
  items: T[],
  getGroupKey: (item: T) => string,
): Array<HistoryGroup<T>> {
  const groups: Array<HistoryGroup<T>> = [];
  for (const item of items) {
    const key = getGroupKey(item);
    const prev = groups[groups.length - 1];
    if (prev && prev.key === key) {
      prev.entries.push(item);
      prev.id = `${item.id}::${key}`;
    } else {
      groups.push({id: `${item.id}::${key}`, key, entries: [item]});
    }
  }
  return groups;
}

export function formatTimeWithSeconds(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatHistoryTimeSpan(oldestIso: string, newestIso: string): string {
  const oldDate = formatDateShort(oldestIso);
  const newDate = formatDateShort(newestIso);
  const oldTime = formatTimeWithSeconds(oldestIso);
  const newTime = formatTimeWithSeconds(newestIso);
  if (oldDate === newDate) {
    return oldTime === newTime ? `${newDate} · ${newTime}` : `${newDate} · ${oldTime} → ${newTime}`;
  }
  return `${oldDate} ${oldTime} → ${newDate} ${newTime}`;
}

export function formatGroupAuthors(entries: Array<{author: {name: string}}>): {
  label: string;
  multiple: boolean;
} {
  const names: string[] = [];
  for (const entry of entries) {
    if (!names.includes(entry.author.name)) names.push(entry.author.name);
  }
  if (names.length <= 1) return {label: names[0] ?? 'Système', multiple: false};
  if (names.length === 2) return {label: `${names[0]}, ${names[1]}`, multiple: true};
  return {label: `${names[0]} +${names.length - 1}`, multiple: true};
}

export function HistoryStatusLine({
  fromStatus,
  toStatus,
  initialPrefix = 'Statut initial : ',
  unchangedPrefix = 'Statut : ',
}: {
  fromStatus?: EstimationStatus | null;
  toStatus: EstimationStatus;
  initialPrefix?: string;
  unchangedPrefix?: string;
}) {
  if (!fromStatus) {
    return (
      <span className="text-[var(--muted)]">
        {initialPrefix}
        <span className={`font-medium ${STATUS_TEXT_CLASSES[toStatus]}`}>
          {STATUS_LABELS[toStatus]}
        </span>
      </span>
    );
  }
  if (fromStatus === toStatus) {
    return (
      <span className="text-[var(--muted)]">
        {unchangedPrefix}
        <span className={`font-medium ${STATUS_TEXT_CLASSES[toStatus]}`}>
          {STATUS_LABELS[toStatus]}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="text-[var(--muted)]">{STATUS_LABELS[fromStatus]}</span>
      <ArrowRight className="h-3 w-3 text-[var(--faint)]" aria-hidden="true" />
      <span className={`font-medium ${STATUS_TEXT_CLASSES[toStatus]}`}>
        {STATUS_LABELS[toStatus]}
      </span>
    </span>
  );
}

function collectFaceAuthors(entries: HistoryEntry[]): ActorProfile[] {
  const unique: ActorProfile[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    if (!seen.has(e.author.name)) {
      seen.add(e.author.name);
      unique.push(e.author);
      if (unique.length === 3) break;
    }
  }
  return unique;
}

function AvatarBadge({
  author,
  variant = 'child',
  interactive = false,
  tooltipUp = false,
}: {
  author: ActorProfile;
  variant?: 'root' | 'child' | 'mini';
  interactive?: boolean;
  tooltipUp?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = resolveActorAvatar(author);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const roleClass = HT_AVATAR_ROLE_CLASS[author.role] ?? 'ht-av--system';
  const sizeClass =
    variant === 'root' ? 'ht-av--root' : variant === 'mini' ? 'ht-av--mini' : '';

  const face = (
    <UserAvatar
      name={author.name}
      src={src}
      initials={author.initials}
      size={variant === 'mini' ? 'xs' : 'md'}
      className="!h-full !w-full !ring-0"
    />
  );

  if (!interactive) {
    return (
      <span
        data-av={variant === 'mini' ? undefined : ''}
        className={`ht-av ${roleClass} ${sizeClass}`}
        aria-hidden="true"
      >
        {face}
      </span>
    );
  }

  return (
    <div className="group relative">
      <button
        type="button"
        data-av=""
        aria-label={
          author.phone
            ? `${author.name}, ${author.roleLabel}, ${author.phone}`
            : `${author.name}, ${author.roleLabel}`
        }
        className={`ht-av ${roleClass} ${sizeClass}`}
      >
        {face}
      </button>
      <div
        role="tooltip"
        className={`pointer-events-none invisible absolute left-0 z-30 w-56 rounded-xl border border-slate-900/20 bg-[#14161f] px-3 py-2 text-xs text-[#f4f5f8] opacity-0 shadow-2xl transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 dark:border-white/[0.12] dark:bg-[#1a1a22] ${
          tooltipUp ? 'bottom-9' : 'top-9'
        }`}
      >
        <p className="font-semibold">{author.name}</p>
        <p className="mt-0.5 text-[11px] text-[#9b99a8]">{author.roleLabel}</p>
        {author.phone && (
          <p className="mt-1 font-mono text-[11px] text-[#d4d2df] tabular-nums">{author.phone}</p>
        )}
      </div>
    </div>
  );
}

function BranchChip({
  branchId,
  controlsId,
  closedLabel,
  openedLabel = 'Masquer',
  leading,
  compact = false,
  onToggle,
}: {
  branchId: string;
  controlsId: string;
  closedLabel: string;
  openedLabel?: string;
  leading?: ReactNode;
  compact?: boolean;
  onToggle: (branchId: string) => void;
}) {
  return (
    <button
      type="button"
      className={`ht-more ${compact ? 'ht-more--compact' : ''}`}
      data-more={branchId}
      aria-expanded="false"
      aria-controls={controlsId}
      onClick={() => onToggle(branchId)}
    >
      {leading}
      <span
        className="ht-more__label"
        data-label=""
        data-closed={closedLabel}
        data-opened={openedLabel}
      >
        <span>{closedLabel}</span>
      </span>
      <svg className="ht-more__chev" data-chev="" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M4.5 6.4 8 9.9l3.5-3.5" />
      </svg>
    </button>
  );
}

interface BranchRecord {
  id: string;
  parent: string;
  row: HTMLElement;
  base: SVGPathElement;
  glow: SVGPathElement;
  core: SVGPathElement;
  draw: number;
  pulse: number;
  d: string;
  onEnter: () => void;
  onLeave: () => void;
}

interface BranchEngine {
  toggle: (id: string) => void;
  paint: () => void;
  cleanup: () => void;
}

function rollLabel(box: HTMLElement, text: string, reduced: boolean) {
  const old = box.firstElementChild as HTMLElement | null;
  if (old && old.textContent === text && box.children.length === 1) return;
  const w0 = box.offsetWidth;
  const neu = document.createElement('span');
  neu.textContent = text;
  box.insertBefore(neu, box.firstChild);
  const w1 = box.offsetWidth;
  if (reduced) {
    Array.from(box.children).forEach((child) => {
      if (child !== neu) child.remove();
    });
    gsap.fromTo(neu, {opacity: 0}, {opacity: 1, duration: 0.25});
    return;
  }
  const prevNum = Number((old?.textContent ?? '').replace(/\D/g, '')) || 0;
  const nextNum = Number(text.replace(/\D/g, '')) || 0;
  const dir = nextNum < prevNum ? -1 : 1;
  gsap.fromTo(
    box,
    {width: w0},
    {width: w1, duration: 0.48, ease: 'back.out(1.6)', clearProps: 'width'},
  );
  gsap.fromTo(
    neu,
    {yPercent: 100 * dir, opacity: 0},
    {yPercent: 0, opacity: 1, duration: 0.4, ease: 'back.out(2)'},
  );
  Array.from(box.children).forEach((child) => {
    if (child === neu) return;
    gsap.to(child, {
      yPercent: -100 * dir,
      opacity: 0,
      duration: 0.24,
      ease: 'power2.in',
      onComplete: () => child.remove(),
    });
  });
}

function squeezeEl(el: HTMLElement, reduced: boolean) {
  if (reduced) return;
  gsap
    .timeline()
    .to(el, {scale: 0.93, duration: 0.085, ease: 'power2.out', overwrite: 'auto'})
    .to(el, {scale: 1, duration: 0.65, ease: 'elastic.out(1.1, 0.45)'});
}

function BranchingThreadCard({
  estimation,
  displayGroups,
  isSupplier,
  totalVisible,
  hasAnyHistory,
}: {
  estimation: Estimation;
  displayGroups: Array<HistoryGroup<HistoryEntry>>;
  isSupplier: boolean;
  totalVisible: number;
  hasAnyHistory: boolean;
}) {
  const glowFilterId = useId().replace(/:/g, '');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const shineRef = useRef<HTMLSpanElement | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const liveRef = useRef<HTMLParagraphElement | null>(null);
  const engineRef = useRef<BranchEngine | null>(null);

  const branchSignature = useMemo(
    () =>
      displayGroups
        .map((g) => `${g.id}[${g.entries.map((e) => e.id).join(',')}]`)
        .join('|'),
    [displayGroups],
  );

  // Pointer-tracking specular spotlight & entrance transition on the floating card
  useIsomorphicLayoutEffect(() => {
    const wrap = wrapRef.current;
    const card = cardRef.current;
    const shine = shineRef.current;
    if (!wrap || !card || !shine) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lightPos = {x: 30, y: 0};
    const applyLight = () => {
      shine.style.setProperty('--mx', `${lightPos.x.toFixed(1)}%`);
      shine.style.setProperty('--my', `${lightPos.y.toFixed(1)}%`);
      card.style.setProperty('--ex', `${lightPos.x.toFixed(1)}%`);
    };
    applyLight();

    const qx = gsap.quickTo(lightPos, 'x', {
      duration: 0.6,
      ease: 'power3.out',
      onUpdate: applyLight,
    });
    const qy = gsap.quickTo(lightPos, 'y', {
      duration: 0.6,
      ease: 'power3.out',
      onUpdate: applyLight,
    });

    const handleMove = (e: PointerEvent) => {
      if (reduced) return;
      const r = card.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      qx(((e.clientX - r.left) / r.width) * 100);
      qy(((e.clientY - r.top) / r.height) * 100);
    };
    card.addEventListener('pointermove', handleMove);

    const intro = reduced
      ? gsap.fromTo(wrap, {opacity: 0}, {opacity: 1, duration: 0.25})
      : gsap.fromTo(
          wrap,
          {opacity: 0, y: 12, scale: 0.986},
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.65,
            ease: 'power3.out',
            clearProps: 'transform',
            onUpdate: () => engineRef.current?.paint(),
          },
        );

    return () => {
      card.removeEventListener('pointermove', handleMove);
      intro.kill();
    };
  }, [estimation.id]);

  // Dynamic SVG branching rails, pulses, avatar rings, hover illumination & GSAP expand/fold
  useIsomorphicLayoutEffect(() => {
    const thread = threadRef.current;
    const svg = svgRef.current;
    const live = liveRef.current;
    if (!thread || !svg) {
      engineRef.current = null;
      return;
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canHover = window.matchMedia('(hover: hover)').matches;

    // Clear previous paths while preserving <defs>
    Array.from(svg.children).forEach((child) => {
      if (child.tagName.toLowerCase() !== 'defs') child.remove();
    });

    const rows: Record<string, HTMLElement> = {};
    const rootRows: HTMLElement[] = [];
    thread.querySelectorAll<HTMLElement>('[data-c]').forEach((el) => {
      const id = el.dataset.c;
      if (id) rows[id] = el;
      if (!el.dataset.parent) rootRows.push(el);
    });

    // Initially mark all collapsed branch containers inert so keyboard tabbing skips hidden controls
    thread.querySelectorAll<HTMLElement>('[data-kids]').forEach((k) => {
      k.setAttribute('inert', '');
      k.style.height = '0px';
      k.style.overflow = 'hidden';
    });

    // Create trunk segments connecting consecutive root avatars
    const trunkPaths: Array<{top: HTMLElement; bottom: HTMLElement; path: SVGPathElement; d: string}> =
      [];
    for (let i = 0; i < rootRows.length - 1; i += 1) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('class', 'ht-trunk');
      svg.appendChild(p);
      trunkPaths.push({top: rootRows[i], bottom: rootRows[i + 1], path: p, d: ''});
    }

    const branches: BranchRecord[] = [];
    const branchMap = new Map<string, BranchRecord>();

    const makePath = (cls: string) => {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('class', cls);
      p.setAttribute('pathLength', '1');
      p.style.opacity = '0';
      svg.appendChild(p);
      return p;
    };

    Object.entries(rows).forEach(([id, row]) => {
      const parent = row.dataset.parent;
      if (!parent || !rows[parent]) return;
      const base = makePath('ht-branch');
      const glow = makePath('ht-pulse-glow');
      const core = makePath('ht-pulse');
      glow.setAttribute('filter', `url(#${glowFilterId})`);
      const record: BranchRecord = {
        id,
        parent,
        row,
        base,
        glow,
        core,
        draw: 0,
        pulse: -1,
        d: '',
        onEnter: () => {
          let cur: BranchRecord | undefined = record;
          while (cur) {
            cur.base.classList.add('is-lit');
            cur = branchMap.get(cur.parent);
          }
        },
        onLeave: () => {
          branches.forEach((b) => b.base.classList.remove('is-lit'));
        },
      };
      if (canHover) {
        row.addEventListener('pointerenter', record.onEnter);
        row.addEventListener('pointerleave', record.onLeave);
      }
      branches.push(record);
      branchMap.set(id, record);
    });

    const spot = (el: HTMLElement, tr: DOMRect, scale: number) => {
      const r = el.getBoundingClientRect();
      return {
        x: (r.left + r.width / 2 - tr.left) / scale,
        y: (r.top + r.height / 2 - tr.top) / scale,
        r: r.width / 2 / scale,
      };
    };

    const paint = () => {
      const tr = thread.getBoundingClientRect();
      if (tr.width <= 0) return;
      const s = tr.width / (thread.offsetWidth || 1) || 1;

      for (const t of trunkPaths) {
        const topAv = t.top.querySelector<HTMLElement>('[data-av]');
        const botAv = t.bottom.querySelector<HTMLElement>('[data-av]');
        if (!topAv || !botAv) continue;
        const pa = spot(topAv, tr, s);
        const pb = spot(botAv, tr, s);
        const y0 = pa.y + pa.r + 4;
        const y1 = pb.y - pb.r - 4;
        if (y1 <= y0) {
          t.path.style.opacity = '0';
          continue;
        }
        const d = `M${pa.x.toFixed(1)} ${y0.toFixed(1)}V${y1.toFixed(1)}`;
        if (d !== t.d) {
          t.d = d;
          t.path.setAttribute('d', d);
        }
        t.path.style.opacity = '1';
      }

      for (const b of branches) {
        if (b.draw <= 0.001 && b.pulse <= -0.99) {
          b.base.style.opacity = '0';
          b.glow.style.opacity = '0';
          b.core.style.opacity = '0';
          continue;
        }
        const parentRow = rows[b.parent];
        const parentAv = parentRow?.querySelector<HTMLElement>('[data-av]');
        const childAv = b.row.querySelector<HTMLElement>('[data-av]');
        if (!parentAv || !childAv) continue;

        const pa = spot(parentAv, tr, s);
        const ch = spot(childAv, tr, s);
        const x0 = pa.x;
        const y0 = pa.y + pa.r + 3;
        const x1 = ch.x - ch.r - 4;
        const y1 = ch.y;
        const R = Math.max(0, Math.min(ELBOW, x1 - x0 - 1, y1 - y0));
        const d = `M${x0.toFixed(1)} ${y0.toFixed(1)}V${(y1 - R).toFixed(1)}A${R.toFixed(1)} ${R.toFixed(1)} 0 0 0 ${(x0 + R).toFixed(1)} ${y1.toFixed(1)}H${x1.toFixed(1)}`;
        if (d !== b.d) {
          b.d = d;
          b.base.setAttribute('d', d);
          b.glow.setAttribute('d', d);
          b.core.setAttribute('d', d);
        }
        b.base.style.strokeDasharray = '1 1';
        b.base.style.strokeDashoffset = String(1 - b.draw);
        b.base.style.opacity = b.draw > 0.001 ? '1' : '0';

        const pulseOn = !reduced && b.pulse > -0.99 && b.pulse < 1.2;
        const len = 0.16;
        const pulseAlpha = pulseOn
          ? String(Math.max(0, Math.min(1, (1.05 - b.pulse) * 4)))
          : '0';
        for (const p of [b.glow, b.core]) {
          p.style.strokeDasharray = `${len} 3`;
          p.style.strokeDashoffset = String(len - b.pulse * (1 + len));
          p.style.opacity = pulseAlpha;
        }
      }
    };

    // Demand-driven ticker: runs at 60fps only while a branch timeline is active
    let activeTweens = 0;
    let tickerActive = false;
    const retainTicker = () => {
      activeTweens += 1;
      if (!tickerActive) {
        tickerActive = true;
        gsap.ticker.add(paint);
      }
    };
    const releaseTicker = () => {
      activeTweens = Math.max(0, activeTweens - 1);
      paint();
      if (activeTweens === 0 && tickerActive) {
        tickerActive = false;
        gsap.ticker.remove(paint);
      }
    };

    const isOpen: Record<string, boolean> = {};
    const runs: Record<string, gsap.core.Timeline | undefined> = {};

    const escapeId = (val: string) =>
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(val)
        : val.replace(/"/g, '\\"');

    const chipOf = (id: string) =>
      thread.querySelector<HTMLElement>(`[data-more="${escapeId(id)}"]`);
    const kidsOf = (id: string) =>
      thread.querySelector<HTMLElement>(`[data-kids="${escapeId(id)}"]`);

    const setRing = (id: string, value: number, quick = false) => {
      const av = rows[id]?.querySelector<HTMLElement>('[data-av]');
      if (!av) return;
      const obj = {r: parseFloat(av.style.getPropertyValue('--ring')) || 0};
      if (quick || reduced) {
        gsap.to(obj, {
          r: value,
          duration: quick ? 0 : 0.25,
          onUpdate: () => av.style.setProperty('--ring', obj.r.toFixed(3)),
        });
        return;
      }
      gsap.to(obj, {
        r: value,
        duration: value ? 0.58 : 0.28,
        ease: value ? 'back.out(2.2)' : 'power2.in',
        onUpdate: () => av.style.setProperty('--ring', obj.r.toFixed(3)),
      });
    };

    const resetNested = (kids: HTMLElement) => {
      const id = kids.dataset.kids;
      if (!id) return;
      if (runs[id]) {
        runs[id]!.kill();
        runs[id] = undefined;
        releaseTicker();
      }
      isOpen[id] = false;
      gsap.set(kids, {height: 0, overflow: 'hidden'});
      kids.setAttribute('inert', '');
      const inner = kids.firstElementChild as HTMLElement | null;
      if (inner) {
        Array.from(inner.children).forEach((el) => {
          if (el.matches('.ht-c')) {
            gsap.set(el, {opacity: 0, y: 0, clearProps: 'filter'});
            const cid = (el as HTMLElement).dataset.c;
            const br = cid ? branchMap.get(cid) : undefined;
            if (br) {
              br.draw = 0;
              br.pulse = -1;
            }
          } else if (el.matches('[data-kids]')) {
            resetNested(el as HTMLElement);
          }
        });
      }
      const chip = chipOf(id);
      if (chip) {
        chip.setAttribute('aria-expanded', 'false');
        const label = chip.querySelector<HTMLElement>('[data-label]');
        if (label) {
          label.textContent = '';
          const sp = document.createElement('span');
          sp.textContent = label.dataset.closed ?? '';
          label.appendChild(sp);
        }
        const chev = chip.querySelector<HTMLElement>('[data-chev]');
        if (chev) gsap.set(chev, {rotation: 0});
      }
      setRing(id, 0, true);
    };

    const toggle = (id: string) => {
      const open = !isOpen[id];
      const kids = kidsOf(id);
      const chip = chipOf(id);
      if (!kids || !chip) return;
      const inner = kids.firstElementChild as HTMLElement | null;
      if (!inner) return;

      isOpen[id] = open;
      squeezeEl(chip, reduced);
      chip.setAttribute('aria-expanded', String(open));
      const label = chip.querySelector<HTMLElement>('[data-label]');
      const chev = chip.querySelector<HTMLElement>('[data-chev]');
      if (label) {
        rollLabel(label, (open ? label.dataset.opened : label.dataset.closed) ?? '', reduced);
      }
      setRing(id, open ? 1 : 0);

      const list = Array.from(inner.children).filter((el): el is HTMLElement =>
        el.matches('.ht-c'),
      );
      const bs = list
        .map((el) => (el.dataset.c ? branchMap.get(el.dataset.c) : undefined))
        .filter((b): b is BranchRecord => Boolean(b));

      const prevTl = runs[id];
      if (prevTl) {
        prevTl.kill();
        releaseTicker();
      }

      retainTicker();
      const tl = gsap.timeline({
        onComplete: () => {
          runs[id] = undefined;
          releaseTicker();
        },
      });
      runs[id] = tl;

      const stagger = list.length > 8 ? Math.max(0.032, 0.52 / list.length) : STAGGER_BASE;

      if (open) {
        kids.removeAttribute('inert');
        if (live) {
          live.textContent =
            list.length === 1
              ? '1 détail de branche affiché'
              : `${list.length} détails de branche affichés`;
        }
        if (reduced) {
          gsap.set(kids, {height: 'auto', overflow: 'visible'});
          if (chev) gsap.set(chev, {rotation: 180});
          bs.forEach((b) => {
            b.draw = 1;
            b.pulse = -1;
          });
          tl.fromTo(list, {opacity: 0}, {opacity: 1, duration: 0.25});
          paint();
          return;
        }
        const targetHeight = inner.scrollHeight;
        tl.fromTo(
          kids,
          {height: kids.offsetHeight, overflow: 'hidden'},
          {height: targetHeight, duration: 0.72, ease: 'expo.out'},
          0,
        )
          .set(kids, {height: 'auto', overflow: 'visible'})
          .fromTo(
            list,
            {opacity: 0, y: -10, filter: 'blur(4px)'},
            {
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
              duration: 0.58,
              ease: `back.out(${BOUNCE})`,
              stagger,
              clearProps: 'filter,transform',
            },
            0.07,
          );
        if (chev) {
          tl.to(chev, {rotation: 180, duration: 0.78, ease: 'elastic.out(1, 0.5)'}, 0);
        }
        bs.forEach((b, i) => {
          tl.fromTo(
            b,
            {draw: 0},
            {draw: 1, duration: BRANCH_TIME, ease: 'power2.inOut'},
            0.02 + i * stagger,
          );
          tl.fromTo(
            b,
            {pulse: -0.05},
            {pulse: 1.25, duration: BRANCH_TIME * 1.32, ease: 'power1.inOut'},
            0.09 + i * stagger,
          );
        });
      } else {
        if (live) live.textContent = 'Branche repliée';
        const nestedKids = Array.from(kids.querySelectorAll<HTMLElement>('[data-kids]'));
        const deepBranches: BranchRecord[] = [];
        nestedKids.forEach((nk) => {
          nk.querySelectorAll<HTMLElement>('.ht-c').forEach((el) => {
            const br = el.dataset.c ? branchMap.get(el.dataset.c) : undefined;
            if (br) deepBranches.push(br);
          });
        });

        if (reduced) {
          if (chev) gsap.set(chev, {rotation: 0});
          tl.to(list, {opacity: 0, duration: 0.2})
            .set(kids, {height: 0, overflow: 'hidden'})
            .add(() => {
              kids.setAttribute('inert', '');
              bs.concat(deepBranches).forEach((b) => {
                b.draw = 0;
                b.pulse = -1;
              });
              nestedKids.forEach(resetNested);
            });
          return;
        }

        const currentHeight = kids.offsetHeight;
        tl.set(kids, {overflow: 'hidden', height: currentHeight}, 0);
        if (chev) {
          tl.to(chev, {rotation: 0, duration: 0.56, ease: 'back.out(2.4)'}, 0);
        }
        tl.to(
          [...list].reverse(),
          {
            opacity: 0,
            y: -6,
            filter: 'blur(3px)',
            duration: 0.24,
            ease: 'power2.in',
            stagger: Math.min(0.045, stagger * 0.6),
          },
          0,
        )
          .to(
            bs.concat(deepBranches),
            {draw: 0, pulse: -1, duration: 0.38, ease: 'power2.in'},
            0,
          )
          .fromTo(
            kids,
            {height: currentHeight},
            {height: 0, duration: 0.52, ease: 'power3.inOut'},
            0.09,
          )
          .add(() => {
            kids.setAttribute('inert', '');
            nestedKids.forEach(resetNested);
          });
      }
    };

    // Subtle staggered entrance for visible root rows
    const rootIntro =
      !reduced && rootRows.length > 0
        ? gsap.fromTo(
            rootRows,
            {opacity: 0, y: 8},
            {
              opacity: 1,
              y: 0,
              duration: 0.42,
              stagger: Math.min(0.045, 0.28 / Math.max(1, rootRows.length)),
              ease: 'power2.out',
              clearProps: 'transform,opacity',
              onUpdate: paint,
            },
          )
        : null;

    paint();
    const rafId = window.requestAnimationFrame(paint);
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => paint()) : null;
    ro?.observe(thread);

    engineRef.current = {
      toggle,
      paint,
      cleanup: () => {},
    };

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      rootIntro?.kill();
      Object.values(runs).forEach((tl) => tl?.kill());
      if (tickerActive) gsap.ticker.remove(paint);
      if (canHover) {
        branches.forEach((b) => {
          b.row.removeEventListener('pointerenter', b.onEnter);
          b.row.removeEventListener('pointerleave', b.onLeave);
        });
      }
      engineRef.current = null;
    };
  }, [branchSignature, glowFilterId]);

  const handleToggle = useCallback((branchId: string) => {
    engineRef.current?.toggle(branchId);
  }, []);

  const renderDiffBranch = (
    ownerNodeId: string,
    visibleChanges: HistoryFieldChange[],
    changes?: HistoryFieldChange[],
    internalChanges?: HistoryFieldChange[],
  ) => {
    if (visibleChanges.length === 0) return null;
    const diffNodeId = `${ownerNodeId}::diff`;
    const kidsId = `ht-kids-${diffNodeId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    return {
      chip: (
        <BranchChip
          branchId={ownerNodeId}
          controlsId={kidsId}
          compact
          closedLabel={
            visibleChanges.length === 1
              ? '1 champ modifié'
              : `${visibleChanges.length} champs modifiés`
          }
          openedLabel="Masquer le détail"
          leading={
            <SlidersHorizontal className="h-3 w-3 text-[var(--muted)]" aria-hidden="true" />
          }
          onToggle={handleToggle}
        />
      ),
      branch: (
        <div className="ht-kids ht-kids--deep" id={kidsId} data-kids={ownerNodeId}>
          <div className="ht-kids__in">
            <div className="ht-c ht-c--diff" data-c={diffNodeId} data-parent={ownerNodeId}>
              <div className="ht-c__av-col">
                <span className="ht-av ht-av--leaf" data-av="" aria-hidden="true">
                  <GitCommitHorizontal className="h-2.5 w-2.5" strokeWidth={2.2} />
                </span>
              </div>
              <div className="ht-c__body">
                <div className="ht-diff-box">
                  <HistoryDiffList
                    changes={changes}
                    internalChanges={internalChanges}
                    isSupplier={isSupplier}
                    compact
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      ),
    };
  };

  const clientTitle = estimation.client.company || estimation.client.name;
  const dossierRef = getDisplayPrimaryRef(estimation);

  return (
    <div ref={wrapRef} className="ht">
      <span className="ht__glow" aria-hidden="true" />
      <article
        ref={cardRef}
        className="ht__card"
        aria-label={`Historique du dossier ${dossierRef}`}
      >
        <div className="ht__fx" aria-hidden="true">
          <span ref={shineRef} className="ht__shine" />
          <span className="ht__edge-light" />
          <span className="ht__grain" />
        </div>

        <header className="ht__head">
          <span className="ht__file">
            <svg className="ht__frame" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 2.5v11M11 2.5v11M2.5 5h11M2.5 11h11" />
            </svg>
            <span className="ht__name" title={clientTitle}>
              {clientTitle}
            </span>
            <span className="ht__sep" aria-hidden="true">
              /
            </span>
            <span className="ht__ref">{dossierRef}</span>
          </span>
          <span className="ht__state">
            <span
              className="ht__state-dot"
              style={{'--dot': STATUS_DOT_VARS[estimation.status]} as CSSProperties}
              aria-hidden="true"
            />
            <span>{STATUS_LABELS[estimation.status]}</span>
          </span>
        </header>

        {!hasAnyHistory ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Clock className="h-7 w-7 text-[var(--faint)]" />
            <p className="mt-3 text-sm font-medium text-[var(--ink)]">Aucun événement enregistré</p>
            <p className="mt-1 max-w-xs text-xs text-[var(--muted)]">
              Les changements de statut et modifications apparaîtront ici automatiquement.
            </p>
          </div>
        ) : totalVisible === 0 ? (
          <p className="py-12 text-center text-xs text-[var(--muted)]">
            Aucun événement dans cette catégorie.
          </p>
        ) : (
          <div ref={threadRef} className="ht__thread">
            <svg ref={svgRef} className="ht__branches" aria-hidden="true">
              <defs>
                <filter id={glowFilterId} x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="2.2" />
                </filter>
              </defs>
            </svg>

            {displayGroups.map((group, groupIdx) => {
              const isLastRoot = groupIdx === displayGroups.length - 1 && displayGroups.length > 1;
              const latest = group.entries[0];
              const count = group.entries.length;
              const rootNodeId = `r-${group.id}`;

              if (count === 1) {
                const visibleChanges = getVisibleChanges(latest, isSupplier);
                const diffUi = renderDiffBranch(
                  rootNodeId,
                  visibleChanges,
                  latest.changes,
                  latest.internalChanges,
                );
                return (
                  <div key={group.id}>
                    <div className="ht-c ht-c--root" data-c={rootNodeId}>
                      <div className="ht-c__av-col">
                        <AvatarBadge
                          author={latest.author}
                          variant="root"
                          interactive
                          tooltipUp={isLastRoot}
                        />
                      </div>
                      <div
                        className={`ht-c__body ${
                          latest.action === 'alerte_risque' ||
                          (latest.action === 'validation_admin' &&
                            latest.actionLabel.toLowerCase().includes('refus'))
                            ? 'rounded-xl border border-rose-600/45 bg-rose-500/10 p-3 dark:border-[#ff7a8a]/45 dark:bg-[#ff7a8a]/12'
                            : latest.action === 'validation_admin' &&
                                latest.actionLabel.toLowerCase().includes('accord')
                              ? 'rounded-xl border border-emerald-500/40 bg-emerald-500/[0.08] p-3 dark:border-[#4fdc9f]/40 dark:bg-[#4fdc9f]/[0.1]'
                              : latest.action === 'validation_admin'
                                ? 'rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-3 dark:border-[#f3ad66]/35 dark:bg-[#f3ad66]/[0.08]'
                                : ''
                        }`}
                      >
                        <div className="ht-c__meta">
                          <div className="ht-c__who-row">
                            <span className="ht-c__who">{latest.author.name}</span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                                latest.action === 'validation_admin' &&
                                latest.actionLabel.toLowerCase().includes('refus')
                                  ? 'text-rose-800 bg-rose-500/16 ring-1 ring-inset ring-rose-600/35 dark:text-[#ffb3bc] dark:bg-[#ff7a8a]/20'
                                  : latest.action === 'validation_admin' &&
                                      latest.actionLabel.toLowerCase().includes('accord')
                                    ? 'text-emerald-800 bg-emerald-500/15 ring-1 ring-inset ring-emerald-600/30 dark:text-[#4fdc9f] dark:bg-[#4fdc9f]/18'
                                    : ACTION_TONE[latest.action]
                              }`}
                            >
                              {latest.actionLabel}
                            </span>
                          </div>
                          <time dateTime={latest.timestamp} className="ht-c__time">
                            {formatDateTime(latest.timestamp, true)}
                          </time>
                        </div>

                        <div className="mt-1 text-[11.5px]">
                          <HistoryStatusLine
                            fromStatus={latest.fromStatus}
                            toStatus={latest.toStatus}
                          />
                        </div>

                        {(latest.details || (!isSupplier && latest.internalPriceDetails)) && (
                          <div className="ht-c__text space-y-1">
                            {latest.details && (
                              <p
                                className={
                                  latest.action === 'validation_admin' &&
                                  latest.actionLabel.toLowerCase().includes('refus')
                                    ? 'font-medium text-rose-800 dark:text-[#ffb3bc]'
                                    : latest.action === 'validation_admin' &&
                                        latest.actionLabel.toLowerCase().includes('accord')
                                      ? 'font-medium text-emerald-800 dark:text-[#86f2c2]'
                                      : undefined
                                }
                              >
                                {latest.details}
                              </p>
                            )}
                            {!isSupplier && latest.internalPriceDetails && (
                              <p className="font-mono text-[11px] text-[var(--ink)] tabular-nums">
                                {latest.internalPriceDetails}
                              </p>
                            )}
                          </div>
                        )}

                        {diffUi?.chip}
                      </div>
                    </div>
                    {diffUi?.branch}
                  </div>
                );
              }

              // Consecutive grouped run: root displays latest event summary, children hang on SVG branches
              const oldest = group.entries[count - 1];
              const previousEntries = group.entries.slice(1);
              const prevCount = previousEntries.length;
              const authors = formatGroupAuthors(group.entries);
              const faces = collectFaceAuthors(previousEntries.length > 0 ? previousEntries : group.entries);
              const spansMultipleDays =
                formatDateShort(oldest.timestamp) !== formatDateShort(latest.timestamp);
              const latestVisibleChanges = getVisibleChanges(latest, isSupplier);
              const groupKidsId = `ht-kids-${rootNodeId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

              return (
                <div key={group.id}>
                  <div className="ht-c ht-c--root" data-c={rootNodeId}>
                    <div className="ht-c__av-col">
                      <AvatarBadge
                        author={latest.author}
                        variant="root"
                        interactive
                        tooltipUp={isLastRoot}
                      />
                    </div>
                    <div className="ht-c__body">
                      <div className="ht-c__meta">
                        <div className="ht-c__who-row">
                          <span className="ht-c__who">{authors.label}</span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                              ACTION_TONE[latest.action]
                            }`}
                          >
                            {latest.actionLabel}
                          </span>
                          <span className="rounded-md border border-[var(--line-strong)] px-1.5 py-px font-mono text-[10px] font-semibold text-[var(--ink-soft)] tabular-nums">
                            ×{count}
                          </span>
                        </div>
                        <time
                          dateTime={latest.timestamp}
                          title={`Dernière : ${formatDateTime(latest.timestamp, true)}`}
                          className="ht-c__time"
                        >
                          {formatHistoryTimeSpan(oldest.timestamp, latest.timestamp)}
                        </time>
                      </div>

                      <div className="mt-1 text-[11.5px]">
                        <HistoryStatusLine
                          fromStatus={oldest.fromStatus}
                          toStatus={latest.toStatus}
                        />
                      </div>

                      {(latest.details || (!isSupplier && latest.internalPriceDetails)) && (
                        <div className="ht-c__text space-y-1">
                          {latest.details && <p>{latest.details}</p>}
                          {!isSupplier && latest.internalPriceDetails && (
                            <p className="font-mono text-[11px] text-[var(--ink)] tabular-nums">
                              {latest.internalPriceDetails}
                            </p>
                          )}
                        </div>
                      )}

                      {latestVisibleChanges.length > 0 && (
                        <div className="ht-diff-box mt-2">
                          <HistoryDiffList
                            changes={latest.changes}
                            internalChanges={latest.internalChanges}
                            isSupplier={isSupplier}
                            compact
                          />
                        </div>
                      )}

                      <BranchChip
                        branchId={rootNodeId}
                        controlsId={groupKidsId}
                        closedLabel={
                          prevCount === 1
                            ? '1 étape précédente'
                            : `${prevCount} étapes précédentes`
                        }
                        openedLabel="Masquer les étapes"
                        leading={
                          <span className="ht-more__faces" aria-hidden="true">
                            {faces.map((faceAuthor) => (
                              <AvatarBadge
                                key={faceAuthor.name}
                                author={faceAuthor}
                                variant="mini"
                              />
                            ))}
                          </span>
                        }
                        onToggle={handleToggle}
                      />
                    </div>
                  </div>

                  <div className="ht-kids" id={groupKidsId} data-kids={rootNodeId}>
                    <div className="ht-kids__in">
                      {previousEntries.map((entry, idx) => {
                        const stepNumber = count - 1 - idx;
                        const childNodeId = `${rootNodeId}::c-${entry.id}`;
                        const childChanges = getVisibleChanges(entry, isSupplier);
                        const childDiffUi = renderDiffBranch(
                          childNodeId,
                          childChanges,
                          entry.changes,
                          entry.internalChanges,
                        );
                        const isLastChild = idx === previousEntries.length - 1;
                        return (
                          <Fragment key={entry.id}>
                            <div
                              className="ht-c"
                              data-c={childNodeId}
                              data-parent={rootNodeId}
                            >
                              <div className="ht-c__av-col">
                                <AvatarBadge
                                  author={entry.author}
                                  variant="child"
                                  interactive
                                  tooltipUp={isLastChild && previousEntries.length > 1}
                                />
                              </div>
                              <div className="ht-c__body">
                                <div className="ht-c__meta">
                                  <div className="ht-c__who-row">
                                    <span className="ht-c__who">{entry.author.name}</span>
                                    <span className="font-mono text-[10.5px] font-medium text-[var(--faint)] tabular-nums">
                                      #{stepNumber}
                                    </span>
                                    {entry.fromStatus && entry.fromStatus !== entry.toStatus && (
                                      <span className="text-[11px]">
                                        <HistoryStatusLine
                                          fromStatus={entry.fromStatus}
                                          toStatus={entry.toStatus}
                                        />
                                      </span>
                                    )}
                                  </div>
                                  <time
                                    dateTime={entry.timestamp}
                                    title={formatDateTime(entry.timestamp, true)}
                                    className="ht-c__time"
                                  >
                                    {spansMultipleDays
                                      ? formatDateTime(entry.timestamp, true)
                                      : formatTimeWithSeconds(entry.timestamp)}
                                  </time>
                                </div>

                                {(entry.details || (!isSupplier && entry.internalPriceDetails)) && (
                                  <div className="ht-c__text space-y-0.5">
                                    {entry.details && <p>{entry.details}</p>}
                                    {!isSupplier && entry.internalPriceDetails && (
                                      <p className="font-mono text-[11px] text-[var(--ink)] tabular-nums">
                                        {entry.internalPriceDetails}
                                      </p>
                                    )}
                                  </div>
                                )}

                                {childDiffUi?.chip}
                              </div>
                            </div>
                            {childDiffUi?.branch}
                          </Fragment>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </article>
      <p ref={liveRef} className="sr-only" aria-live="polite" />
    </div>
  );
}

export function HistoryDrawer({estimation, role, onClose}: HistoryDrawerProps) {
  const isExternal = isExternalPartnerRole(role);
  const [category, setCategory] = useState<HistoryCategory>('all');
  const [grouped, setGrouped] = useState(true);

  useEffect(() => {
    setCategory('all');
  }, [estimation?.id]);

  const sortedHistory = useMemo(() => {
    if (!estimation) return [];
    return [...(estimation.history ?? [])]
      .filter((entry) => !(isExternal && entry.internalOnly))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [estimation, isExternal]);

  const visibleHistory = useMemo(
    () => sortedHistory.filter((entry) => matchesHistoryCategory(entry.action, category)),
    [sortedHistory, category],
  );

  const consecutiveGroups = useMemo(
    () =>
      groupConsecutiveHistory(visibleHistory, (entry) => `${entry.action}::${entry.actionLabel}`),
    [visibleHistory],
  );

  const hasCollapsibleGroups = consecutiveGroups.length < visibleHistory.length;

  const displayGroups = useMemo(
    () =>
      grouped
        ? consecutiveGroups
        : visibleHistory.map((entry) => ({
            id: entry.id,
            key: entry.id,
            entries: [entry],
          })),
    [grouped, consecutiveGroups, visibleHistory],
  );

  const threadKey = `${estimation?.id ?? 'none'}::${category}::${grouped ? 'g' : 'f'}`;
  const subtitleClient = estimation
    ? !isExternal || hasVisibleSection(estimation, role, 'clientIdentity')
      ? estimation.client?.company || estimation.client?.name || 'Dossier'
      : 'Client masqué'
    : '';

  return (
    <SlideOver
      open={Boolean(estimation)}
      onClose={onClose}
      title="Historique & Traçabilité"
      headerExtra={<SectionHelpButton helpKey="history.main" />}
      subtitle={
        estimation ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
            <span className="font-medium text-[var(--ink)]">{subtitleClient}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[var(--ink-soft)]">{estimation.number}</span>
            <span aria-hidden="true">·</span>
            <span>
              {sortedHistory.length} événement{sortedHistory.length > 1 ? 's' : ''} tracé
              {sortedHistory.length > 1 ? 's' : ''}
            </span>
          </div>
        ) : undefined
      }
      size="lg"
    >
      {estimation && (
        <div className="space-y-4">
          {sortedHistory.length > 0 && (
            <div className="flex items-center gap-2">
              <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                {DRAWER_CATEGORIES.filter(
                  (c) =>
                    !(
                      isExternal &&
                      (c.id === 'paiements' ||
                        c.id === 'clients' ||
                        c.id === 'acces' ||
                        (role === 'transitaire' && c.id === 'messages'))
                    ),
                ).map((cat) => {
                  const active = category === cat.id;
                  const count = sortedHistory.filter((e) =>
                    matchesHistoryCategory(e.action, cat.id),
                  ).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setCategory(cat.id)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'obs-thumb text-[var(--ink)]'
                          : 'text-[var(--muted)] hover:bg-slate-900/[0.04] hover:text-[var(--ink)] dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <span>{cat.label}</span>
                      <span className="font-mono text-[10.5px] text-[var(--faint)] tabular-nums">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
              {hasCollapsibleGroups && (
                <button
                  type="button"
                  aria-pressed={grouped}
                  onClick={() => setGrouped((prev) => !prev)}
                  title="Regrouper uniquement les actions identiques consécutives sans modifier l’ordre chronologique"
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    grouped
                      ? 'border-[var(--line-strong)] bg-slate-900/[0.04] text-[var(--ink)] dark:bg-white/[0.05]'
                      : 'border-transparent text-[var(--muted)] hover:border-[var(--line)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  <span>{grouped ? 'Regroupé' : 'À plat'}</span>
                </button>
              )}
            </div>
          )}

          <BranchingThreadCard
            key={threadKey}
            estimation={estimation}
            displayGroups={displayGroups}
            isSupplier={isExternal}
            totalVisible={visibleHistory.length}
            hasAnyHistory={sortedHistory.length > 0}
          />
        </div>
      )}
    </SlideOver>
  );
}
