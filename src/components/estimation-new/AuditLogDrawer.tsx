'use client';

import {ChevronDown, Clock, Layers, Search, X} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import type {AuditLogEntry} from '@/lib/estimation-new/types/estimation';
import {formatDateShort, formatDateTime} from '@/lib/estimation-new/utils/calculations';
import {
  ACTION_TONE,
  AVATAR_TONE,
  HistoryDiffList,
  HistoryStatusLine,
  formatGroupAuthors,
  formatHistoryTimeSpan,
  formatTimeWithSeconds,
  groupConsecutiveHistory,
  matchesHistoryCategory,
  type HistoryCategory,
} from './HistoryDrawer';
import {SlideOver} from './SlideOver';
import {UserAvatar} from './UserAvatar';

interface AuditLogDrawerProps {
  open: boolean;
  entries: AuditLogEntry[];
  existingIds: Set<string>;
  onClose: () => void;
  onOpenDossier: (estimationId: string) => void;
}

const AUDIT_CATEGORIES: Array<{id: HistoryCategory; label: string}> = [
  {id: 'all', label: 'Tout'},
  {id: 'acces', label: 'Accès & partage'},
  {id: 'statuts', label: 'Statuts'},
  {id: 'paiements', label: 'Paiements'},
  {id: 'clients', label: 'Clients'},
  {id: 'suivi', label: 'Suivi'},
  {id: 'editions', label: 'Éditions'},
  {id: 'messages', label: 'Messages'},
  {id: 'appels', label: 'Appels'},
  {id: 'suppressions', label: 'Suppressions'},
];

const INITIAL_LIMIT = 80;

export function AuditLogDrawer({
  open,
  entries,
  existingIds,
  onClose,
  onOpenDossier,
}: AuditLogDrawerProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<HistoryCategory>('all');
  const [limit, setLimit] = useState(INITIAL_LIMIT);
  const [grouped, setGrouped] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!open) {
      setQuery('');
      setCategory('all');
      setLimit(INITIAL_LIMIT);
      setExpandedGroups(new Set());
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (!matchesHistoryCategory(entry.action, category)) return false;
      if (!q) return true;
      const diffText = [...(entry.changes ?? []), ...(entry.internalChanges ?? [])]
        .map((c) => `${c.field} ${c.from} ${c.to}`)
        .join(' ');
      const haystack = [
        entry.estimationNumber,
        entry.orderNumber ?? '',
        entry.clientLabel,
        entry.author.name,
        entry.author.roleLabel,
        entry.actionLabel,
        entry.details ?? '',
        entry.internalPriceDetails ?? '',
        diffText,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, category, query]);

  const consecutiveGroups = useMemo(
    () =>
      groupConsecutiveHistory(
        filtered,
        (entry) => `${entry.estimationId}::${entry.action}::${entry.actionLabel}`,
      ),
    [filtered],
  );

  const hasCollapsibleGroups = consecutiveGroups.length < filtered.length;

  const displayGroups = useMemo(
    () =>
      grouped
        ? consecutiveGroups
        : filtered.map((entry) => ({
            id: `${entry.estimationId}-${entry.id}`,
            key: entry.id,
            entries: [entry],
          })),
    [grouped, consecutiveGroups, filtered],
  );

  const displayedGroups = displayGroups.slice(0, limit);
  const shownEventCount = displayedGroups.reduce((acc, g) => acc + g.entries.length, 0);
  const remainingEvents = filtered.length - shownEventCount;

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title="Journal global d’activité"
      subtitle={
        <span className="tabular-nums">
          {entries.length} événement{entries.length > 1 ? 's' : ''} conservé
          {entries.length > 1 ? 's' : ''} (y compris les suppressions définitives)
        </span>
      }
      size="lg"
    >
      <div className="space-y-4">
        {/* Search */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(INITIAL_LIMIT);
            }}
            placeholder="Rechercher par dossier, client, auteur, action ou champ modifié…"
            className="obs-input h-9 w-full rounded-full pl-9 pr-8 text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Effacer la recherche"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Category pills + consecutive grouping toggle */}
        <div className="flex items-center gap-2 border-b border-[var(--line)] pb-3">
          <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {AUDIT_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              const count = entries.filter((e) => matchesHistoryCategory(e.action, cat.id)).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setCategory(cat.id);
                    setLimit(INITIAL_LIMIT);
                  }}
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
              title="Regrouper uniquement les actions identiques consécutives d’un même dossier sans modifier l’ordre chronologique"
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

        {displayedGroups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <Clock className="h-7 w-7 text-[var(--faint)]" />
            <p className="mt-3 text-sm font-medium text-[var(--ink)]">Aucun événement trouvé</p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Ajustez la recherche ou le filtre pour consulter les autres traces.
            </p>
          </div>
        ) : (
          <ol className="relative space-y-5 pt-1 before:absolute before:bottom-3 before:left-[15px] before:top-4 before:w-px before:bg-[var(--line)]">
            {displayedGroups.map((group) => {
              const latest = group.entries[0];
              const stillExists = existingIds.has(latest.estimationId);

              if (group.entries.length === 1) {
                const entry = latest;
                return (
                  <li key={`${entry.estimationId}-${entry.id}`} className="relative pl-11">
                    <div className="group absolute left-0 top-0.5">
                      <UserAvatar
                        name={entry.author.name}
                        src={entry.author.avatarUrl}
                        initials={entry.author.initials}
                        size="md"
                        ring
                      />
                      <div
                        role="tooltip"
                        className="pointer-events-none invisible absolute left-0 top-10 z-20 w-56 rounded-xl border border-slate-900/20 bg-[#14161f] px-3 py-2 text-xs text-[#f4f5f8] opacity-0 shadow-2xl transition-opacity duration-150 group-hover:visible group-hover:opacity-100 dark:border-white/[0.12] dark:bg-[#1a1a22]"
                      >
                        <div className="flex items-center gap-2">
                          <UserAvatar
                            name={entry.author.name}
                            src={entry.author.avatarUrl}
                            initials={entry.author.initials}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{entry.author.name}</p>
                            <p className="truncate text-[11px] text-[#9b99a8]">
                              {entry.author.roleLabel}
                            </p>
                          </div>
                        </div>
                        {entry.author.phone && (
                          <p className="mt-1.5 font-mono text-[11px] text-[#d4d2df] tabular-nums">
                            {entry.author.phone}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Header: dossier reference + action + timestamp */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                            ACTION_TONE[entry.action]
                          }`}
                        >
                          {entry.actionLabel}
                        </span>
                        {stillExists ? (
                          <button
                            type="button"
                            onClick={() => onOpenDossier(entry.estimationId)}
                            className="font-mono text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline tabular-nums whitespace-nowrap"
                          >
                            {entry.orderNumber ? `${entry.orderNumber} · ` : ''}
                            {entry.estimationNumber}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--muted)] tabular-nums whitespace-nowrap">
                            <span className="line-through">{entry.estimationNumber}</span>
                            <span className="font-sans text-[11px] font-medium text-rose-700 dark:text-[#fb7185]">
                              Supprimé
                            </span>
                          </span>
                        )}
                        <span className="truncate text-xs text-[var(--ink-soft)]">
                          {entry.clientLabel}
                        </span>
                      </div>
                      <time
                        dateTime={entry.timestamp}
                        className="font-mono text-[11px] text-[var(--muted)] tabular-nums whitespace-nowrap"
                      >
                        {formatDateTime(entry.timestamp, true)}
                      </time>
                    </div>

                    {/* Author + status line */}
                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--muted)]">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-soft)]">
                        <UserAvatar
                          name={entry.author.name}
                          src={entry.author.avatarUrl}
                          initials={entry.author.initials}
                          size="xs"
                        />
                        {entry.author.name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{entry.mode === 'vente' ? 'Vente' : 'Location'}</span>
                      <span aria-hidden="true">·</span>
                      {entry.action === 'suppression' ? (
                        <span className="font-medium text-red-700 dark:text-[#f87171]">
                          Retiré définitivement
                        </span>
                      ) : (
                        <HistoryStatusLine
                          fromStatus={entry.fromStatus}
                          toStatus={entry.toStatus}
                          initialPrefix="Initial : "
                          unchangedPrefix=""
                        />
                      )}
                    </div>

                    {(entry.details || entry.internalPriceDetails) && (
                      <div className="mt-1.5 space-y-1 text-xs leading-relaxed text-[var(--ink-soft)]">
                        {entry.details && <p>{entry.details}</p>}
                        {entry.internalPriceDetails && (
                          <p className="font-mono text-[11px] text-[var(--ink)] tabular-nums">
                            {entry.internalPriceDetails}
                          </p>
                        )}
                      </div>
                    )}

                    <HistoryDiffList
                      changes={entry.changes}
                      internalChanges={entry.internalChanges}
                      isSupplier={false}
                    />
                  </li>
                );
              }

              const oldest = group.entries[group.entries.length - 1];
              const count = group.entries.length;
              const isOpen = expandedGroups.has(group.id);
              const authors = formatGroupAuthors(group.entries);
              const spansMultipleDays =
                formatDateShort(oldest.timestamp) !== formatDateShort(latest.timestamp);

              return (
                <li key={group.id} className="relative pl-11">
                  <div className="group absolute left-0 top-1">
                    <UserAvatar
                      name={latest.author.name}
                      src={latest.author.avatarUrl}
                      initials={latest.author.initials}
                      size="md"
                      ring
                    />
                    <div
                      role="tooltip"
                      className="pointer-events-none invisible absolute left-0 top-10 z-20 w-56 rounded-xl border border-slate-900/20 bg-[#14161f] px-3 py-2 text-xs text-[#f4f5f8] opacity-0 shadow-2xl transition-opacity duration-150 group-hover:visible group-hover:opacity-100 dark:border-white/[0.12] dark:bg-[#1a1a22]"
                    >
                      <div className="flex items-center gap-2">
                        <UserAvatar
                          name={latest.author.name}
                          src={latest.author.avatarUrl}
                          initials={latest.author.initials}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{latest.author.name}</p>
                          <p className="truncate text-[11px] text-[#9b99a8]">
                            {latest.author.roleLabel}
                          </p>
                        </div>
                      </div>
                      {latest.author.phone && (
                        <p className="mt-1.5 font-mono text-[11px] text-[#d4d2df] tabular-nums">
                          {latest.author.phone}
                        </p>
                      )}
                    </div>
                  </div>

                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    onClick={() => toggleGroup(group.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleGroup(group.id);
                      }
                    }}
                    className="-mx-2.5 -my-1 cursor-pointer rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-slate-900/[0.035] dark:hover:bg-white/[0.035]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                            ACTION_TONE[latest.action]
                          }`}
                        >
                          {latest.actionLabel}
                        </span>
                        <span className="rounded-md border border-[var(--line-strong)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--ink-soft)] tabular-nums">
                          ×{count}
                        </span>
                        {stillExists ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDossier(latest.estimationId);
                            }}
                            className="font-mono text-xs font-medium text-[var(--accent)] underline-offset-2 hover:underline tabular-nums whitespace-nowrap"
                          >
                            {latest.orderNumber ? `${latest.orderNumber} · ` : ''}
                            {latest.estimationNumber}
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--muted)] tabular-nums whitespace-nowrap">
                            <span className="line-through">{latest.estimationNumber}</span>
                            <span className="font-sans text-[11px] font-medium text-rose-700 dark:text-[#fb7185]">
                              Supprimé
                            </span>
                          </span>
                        )}
                        <span className="truncate text-xs text-[var(--ink-soft)]">
                          {latest.clientLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <time
                          dateTime={latest.timestamp}
                          className="font-mono text-[11px] text-[var(--muted)] tabular-nums whitespace-nowrap"
                        >
                          {formatHistoryTimeSpan(oldest.timestamp, latest.timestamp)}
                        </time>
                        <ChevronDown
                          className={`h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--muted)]">
                      <span className="font-medium text-[var(--ink-soft)]">{authors.label}</span>
                      <span aria-hidden="true">·</span>
                      <span>{latest.mode === 'vente' ? 'Vente' : 'Location'}</span>
                      <span aria-hidden="true">·</span>
                      {latest.action === 'suppression' ? (
                        <span className="font-medium text-red-700 dark:text-[#f87171]">
                          Retiré définitivement
                        </span>
                      ) : (
                        <HistoryStatusLine
                          fromStatus={oldest.fromStatus}
                          toStatus={latest.toStatus}
                          initialPrefix="Initial : "
                          unchangedPrefix=""
                        />
                      )}
                    </div>

                    {!isOpen && (latest.details || latest.internalPriceDetails) && (
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--ink-soft)]">
                        {latest.details || latest.internalPriceDetails}
                      </p>
                    )}
                  </div>

                  <div className="est-acc" data-open={isOpen ? 'true' : 'false'}>
                    <div className="est-acc__inner">
                      <ol className="ml-1 mt-2 divide-y divide-[var(--line)] border-l border-[var(--line-strong)] pl-3.5">
                        {group.entries.map((entry, idx) => {
                          const stepNumber = count - idx;
                          return (
                            <li
                              key={`${entry.estimationId}-${entry.id}`}
                              className="py-2.5 first:pt-1 last:pb-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[10.5px] font-medium text-[var(--faint)] tabular-nums">
                                    #{stepNumber}
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-soft)]">
                                    <UserAvatar
                                      name={entry.author.name}
                                      src={entry.author.avatarUrl}
                                      initials={entry.author.initials}
                                      size="xs"
                                    />
                                    {entry.author.name}
                                  </span>
                                  {entry.fromStatus && entry.fromStatus !== entry.toStatus && (
                                    <HistoryStatusLine
                                      fromStatus={entry.fromStatus}
                                      toStatus={entry.toStatus}
                                      unchangedPrefix=""
                                    />
                                  )}
                                </div>
                                <time
                                  dateTime={entry.timestamp}
                                  title={formatDateTime(entry.timestamp, true)}
                                  className="font-mono text-[11px] text-[var(--muted)] tabular-nums whitespace-nowrap"
                                >
                                  {spansMultipleDays
                                    ? formatDateTime(entry.timestamp, true)
                                    : formatTimeWithSeconds(entry.timestamp)}
                                </time>
                              </div>
                              {(entry.details || entry.internalPriceDetails) && (
                                <div className="mt-1 space-y-0.5 text-xs leading-relaxed text-[var(--ink-soft)]">
                                  {entry.details && <p>{entry.details}</p>}
                                  {entry.internalPriceDetails && (
                                    <p className="font-mono text-[11px] text-[var(--ink)] tabular-nums">
                                      {entry.internalPriceDetails}
                                    </p>
                                  )}
                                </div>
                              )}
                              <HistoryDiffList
                                changes={entry.changes}
                                internalChanges={entry.internalChanges}
                                isSupplier={false}
                              />
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {displayGroups.length > limit && (
          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={() => setLimit((n) => n + INITIAL_LIMIT)}
              className="obs-btn rounded-full px-4 py-1.5 text-xs font-medium"
            >
              Afficher plus ({remainingEvents} événement{remainingEvents > 1 ? 's' : ''} restant
              {remainingEvents > 1 ? 's' : ''})
            </button>
          </div>
        )}
      </div>
    </SlideOver>
  );
}
