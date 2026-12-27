'use client';

import {
  BookOpen,
  ChevronDown,
  Eye,
  EyeOff,
  Lightbulb,
  Search,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {
  HELP_CATEGORY_LABELS,
  HELP_GUIDE_TOPICS,
  HELP_ROLE_LABELS,
  HELP_STATS,
  type HelpRoleFilter,
} from '@/lib/estimation-new/content/helpContent';
import type {UserRole} from '@/lib/estimation-new/types/estimation';
import {SlideOver} from './SlideOver';

interface HelpGuideDrawerProps {
  open: boolean;
  role: UserRole;
  showContextualHelp: boolean;
  onToggleContextualHelp: (next: boolean) => void;
  onClose: () => void;
}

const ROLE_ORDER: HelpRoleFilter[] = [
  'all',
  'admin',
  'commercial',
  'fournisseur',
  'transitaire',
  'entrepot',
  'client',
];

function mapUserRoleToFilter(role: UserRole): HelpRoleFilter {
  switch (role) {
    case 'admin':
    case 'commercial':
    case 'fournisseur':
    case 'transitaire':
    case 'entrepot':
    case 'client':
      return role;
    default:
      return 'all';
  }
}

export function HelpGuideDrawer({
  open,
  role,
  showContextualHelp,
  onToggleContextualHelp,
  onClose,
}: HelpGuideDrawerProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<HelpRoleFilter>(() =>
    mapUserRoleToFilter(role),
  );
  const [expandedId, setExpandedId] = useState<string | null>(
    HELP_GUIDE_TOPICS[0]?.id ?? null,
  );

  useEffect(() => {
    if (!open) return;
    setRoleFilter(mapUserRoleToFilter(role));
    setSearch('');
  }, [open, role]);

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return HELP_GUIDE_TOPICS.filter((topic) => {
      if (roleFilter !== 'all' && !topic.roles.includes(roleFilter)) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        topic.title,
        topic.summary,
        HELP_CATEGORY_LABELS[topic.category],
        topic.tip ?? '',
        ...topic.details,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [search, roleFilter]);

  useEffect(() => {
    if (filteredTopics.length === 1) {
      setExpandedId(filteredTopics[0].id);
    } else if (
      expandedId &&
      !filteredTopics.some((topic) => topic.id === expandedId)
    ) {
      setExpandedId(filteredTopics[0]?.id ?? null);
    }
  }, [filteredTopics, expandedId]);

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      size="lg"
      title="Guide d’aide PixiaTech"
      subtitle={`${HELP_STATS.topicsCount} guides · ${HELP_STATS.sectionsCount} sections et ${HELP_STATS.optionsCount} options documentées`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11.5px] text-[var(--muted)]">
            {showContextualHelp
              ? 'Les boutons « i » sont visibles sur tous les écrans.'
              : 'Les boutons « i » sont masqués. Ce guide reste toujours accessible via « ? ».'}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="obs-btn-primary rounded-full px-4 py-1.5 text-xs font-semibold"
          >
            Fermer
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Global contextual help toggle card */}
        <div className="flex items-start justify-between gap-4 rounded-2xl border border-[var(--line)] bg-slate-900/[0.02] p-4 dark:bg-white/[0.03]">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                showContextualHelp
                  ? 'border-[var(--accent)]/35 bg-[var(--accent)]/12 text-[var(--accent)]'
                  : 'border-[var(--line)] bg-slate-900/[0.03] text-[var(--muted)] dark:bg-white/[0.05]'
              }`}
            >
              {showContextualHelp ? (
                <Eye className="h-4 w-4" aria-hidden="true" />
              ) : (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[var(--ink)]">
                Afficher les aides « i » dans l’application
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--muted)]">
                Idéal pour découvrir chaque nouvelle option. Désactivez si vous connaissez déjà tous les écrans.
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showContextualHelp}
            aria-label="Afficher les aides contextuelles dans l’application"
            onClick={() => onToggleContextualHelp(!showContextualHelp)}
            className={`relative mt-1 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--panel-top)] ${
              showContextualHelp
                ? 'bg-orange-500 dark:bg-[#f97316]'
                : 'bg-slate-300 dark:bg-white/[0.14]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                showContextualHelp ? 'translate-x-[18px] dark:bg-[#0b0d14]' : 'translate-x-[2px]'
              }`}
            />
          </button>
        </div>

        {/* Search bar */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="text"
            role="searchbox"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une option (ex. acompte, relouer, délais, vert, transitaire…)"
            aria-label="Rechercher dans le guide d’aide"
            className="obs-input w-full rounded-xl py-2.5 pl-10 pr-9 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Effacer la recherche"
              className="absolute right-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[var(--muted)] hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.08]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Role filter */}
        <div
          role="tablist"
          aria-label="Filtrer l’aide par rôle"
          className="flex flex-wrap items-center gap-1.5"
        >
          {ROLE_ORDER.map((r) => {
            const active = roleFilter === r;
            return (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRoleFilter(r)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[var(--accent)]/60 bg-[var(--accent)]/12 text-[var(--ink)]'
                    : 'border-[var(--line)] bg-transparent text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--ink)]'
                }`}
              >
                {HELP_ROLE_LABELS[r]}
              </button>
            );
          })}
        </div>

        {/* Topics list */}
        {filteredTopics.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--line-strong)] px-4 py-10 text-center">
            <BookOpen
              className="mx-auto h-6 w-6 text-[var(--muted)]"
              aria-hidden="true"
            />
            <p className="mt-2 text-[13px] font-semibold text-[var(--ink)]">
              Aucun sujet trouvé
            </p>
            <p className="mt-1 text-[11.5px] text-[var(--muted)]">
              Essayez un autre mot-clé ou sélectionnez « Tous les rôles ».
            </p>
            {(search || roleFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setRoleFilter('all');
                }}
                className="obs-btn mt-4 rounded-full px-3.5 py-1.5 text-xs font-medium"
              >
                Réinitialiser les filtres
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredTopics.map((topic) => {
              const isExpanded = expandedId === topic.id;
              return (
                <article
                  key={topic.id}
                  className={`overflow-hidden rounded-2xl border transition-colors ${
                    isExpanded
                      ? 'border-[var(--accent)]/40 bg-slate-900/[0.02] dark:bg-white/[0.035]'
                      : 'border-[var(--line)] bg-transparent hover:border-[var(--line-strong)]'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedId((prev) => (prev === topic.id ? null : topic.id))
                    }
                    className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--accent)]">
                        {HELP_CATEGORY_LABELS[topic.category]}
                      </p>
                      <h3 className="mt-0.5 text-[13px] font-semibold leading-snug text-[var(--ink)]">
                        {topic.title}
                      </h3>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--muted)]">
                        {topic.summary}
                      </p>
                    </div>
                    <ChevronDown
                      className={`mt-1 h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-200 ${
                        isExpanded ? 'rotate-180 text-[var(--accent)]' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {isExpanded && (
                    <div className="space-y-3 border-t border-[var(--line)] px-4 py-3.5">
                      <ul className="space-y-2 text-[12px] leading-relaxed text-[var(--ink-soft)]">
                        {topic.details.map((line) => (
                          <li key={line} className="flex items-start gap-2">
                            <span
                              aria-hidden="true"
                              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                            />
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>

                      {topic.tip && (
                        <div className="flex items-start gap-2 rounded-xl border border-[var(--accent)]/25 bg-[var(--accent)]/[0.07] px-3 py-2.5 text-[11.5px] leading-relaxed text-[var(--ink-soft)]">
                          <Lightbulb
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                            aria-hidden="true"
                          />
                          <span>
                            <strong className="font-semibold text-[var(--ink)]">
                              À retenir :{' '}
                            </strong>
                            {topic.tip}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[10.5px] text-[var(--muted)]">
                        <span className="font-medium text-[var(--ink-soft)]">
                          Concerne :
                        </span>
                        <span>
                          {topic.roles.map((r) => HELP_ROLE_LABELS[r]).join(' · ')}
                        </span>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </SlideOver>
  );
}
