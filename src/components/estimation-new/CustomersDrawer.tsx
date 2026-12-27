'use client';

import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MailCheck,
  Search,
  Users,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  CUSTOMER_ACCESS_LABELS,
  type Customer,
  type CustomerAccessStatus,
  type Estimation,
  type UserRole,
} from '@/lib/estimation-new/types/estimation';
import {canRoleAccessCustomerPortalOrLink} from '@/lib/estimation-new/shared/orderRules';
import {formatDateShort} from '@/lib/estimation-new/utils/calculations';
import {makeSecureClientUrl} from '@/lib/estimation-new/utils/commerce';
import {SectionHelpButton} from './HelpTooltip';
import {SlideOver} from './SlideOver';
import {UserAvatar} from './UserAvatar';

interface CustomersDrawerProps {
  open: boolean;
  role: UserRole;
  customers: Customer[];
  estimations: Estimation[];
  highlightedCustomerId?: string | null;
  fallbackCustomer?: Customer | null;
  fallbackIsTest?: boolean;
  onClose: () => void;
  onCopyLink: (url: string, label: string) => void;
  onCopyCustomerLink?: (customer: Customer) => Promise<boolean> | boolean | void;
  onOpenClientPortal: (customerId: string) => void;
}

type StatusFilter = 'all' | CustomerAccessStatus;

export function CustomersDrawer({
  open,
  role,
  customers,
  estimations,
  highlightedCustomerId = null,
  fallbackCustomer = null,
  fallbackIsTest = false,
  onClose,
  onCopyLink,
  onCopyCustomerLink,
  onOpenClientPortal,
}: CustomersDrawerProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const allDisplayedCustomers = useMemo(() => {
    if (
      fallbackCustomer &&
      !customers.some(
        (c) =>
          c.id === fallbackCustomer.id ||
          (fallbackCustomer.email &&
            c.email.trim().toLowerCase() === fallbackCustomer.email.trim().toLowerCase()),
      )
    ) {
      return [fallbackCustomer, ...customers];
    }
    return customers;
  }, [customers, fallbackCustomer]);

  const fallbackId =
    fallbackCustomer &&
    !customers.some(
      (c) =>
        c.id === fallbackCustomer.id ||
        (fallbackCustomer.email &&
          c.email.trim().toLowerCase() === fallbackCustomer.email.trim().toLowerCase()),
    )
      ? fallbackCustomer.id
      : null;

  useEffect(() => {
    if (!open || !highlightedCustomerId) return;
    setSearch('');
    setFilter('all');
    const timer = window.setTimeout(() => {
      const el = itemRefs.current.get(highlightedCustomerId);
      el?.scrollIntoView({block: 'center', behavior: 'smooth'});
    }, 120);
    return () => window.clearTimeout(timer);
  }, [open, highlightedCustomerId, allDisplayedCustomers.length]);

  const countsByCustomer = useMemo(() => {
    const map = new Map<string, {quotes: number; orders: number; active: number}>();
    for (const est of estimations) {
      const entry = map.get(est.customerId) ?? {quotes: 0, orders: 0, active: 0};
      if (est.orderNumber) entry.orders += 1;
      else entry.quotes += 1;
      if (est.status !== 'corbeille' && est.status !== 'archive') entry.active += 1;
      map.set(est.customerId, entry);
    }
    return map;
  }, [estimations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDisplayedCustomers
      .filter((c) => {
        if (filter !== 'all' && c.accessStatus !== filter) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.company.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const pinnedId = fallbackId || (open ? highlightedCustomerId : null);
        if (pinnedId) {
          if (a.id === pinnedId) return -1;
          if (b.id === pinnedId) return 1;
        }
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [allDisplayedCustomers, filter, search, fallbackId, open, highlightedCustomerId]);

  const statusCounts = useMemo(
    () => ({
      all: allDisplayedCustomers.length,
      provisional: allDisplayedCustomers.filter((c) => c.accessStatus === 'provisional').length,
      active: allDisplayedCustomers.filter((c) => c.accessStatus === 'active').length,
      disabled: allDisplayedCustomers.filter((c) => c.accessStatus === 'disabled').length,
    }),
    [allDisplayedCustomers],
  );

  const handleCopy = async (cus: Customer) => {
    if (onCopyCustomerLink) {
      const ok = await onCopyCustomerLink(cus);
      if (ok === false) return;
    } else {
      onCopyLink(makeSecureClientUrl(cus.provisionalToken), `Lien sécurisé · ${cus.name}`);
    }
    setCopiedId(cus.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === cus.id ? null : prev)), 1800);
  };

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      size="lg"
      title={`Fichier clients (${allDisplayedCustomers.length})`}
      subtitle="Fiches dédupliquées par e-mail · comptes provisoires activés après paiement confirmé"
      headerExtra={<SectionHelpButton helpKey="customers.main" />}
      footer={
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="obs-btn rounded-full px-4 py-2 text-xs font-medium"
          >
            Fermer
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom, société, e-mail, téléphone…"
            className="obs-input w-full rounded-full py-2 pl-9 pr-4 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-4 border-b border-[var(--line)] text-xs">
          {(
            [
              {id: 'all', label: 'Tous'},
              {id: 'provisional', label: 'Provisoires'},
              {id: 'active', label: 'Actifs'},
              {id: 'disabled', label: 'Désactivés'},
            ] as const
          ).map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`-mb-px border-b-2 pb-2 font-medium transition-colors ${
                  active
                    ? 'border-[var(--accent)] text-[var(--ink)]'
                    : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {item.label}{' '}
                <span className="font-mono text-[11px] text-[var(--muted)]">
                  {statusCounts[item.id]}
                </span>
              </button>
            );
          })}
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-[var(--muted)]">
            <Users className="mb-2 h-6 w-6 opacity-40" />
            Aucun client ne correspond à cette recherche.
          </div>
        ) : (
          <div>
            {filtered.map((cus) => {
              const counts = countsByCustomer.get(cus.id) ?? {quotes: 0, orders: 0, active: 0};
              const isHighlighted =
                open && Boolean(highlightedCustomerId) && cus.id === highlightedCustomerId;
              return (
                <div
                  key={cus.id}
                  ref={(node) => {
                    if (node) itemRefs.current.set(cus.id, node);
                    else itemRefs.current.delete(cus.id);
                  }}
                  data-highlighted={isHighlighted ? 'true' : undefined}
                  aria-selected={isHighlighted || undefined}
                  className={`space-y-1.5 py-3.5 text-xs transition-colors ${
                    isHighlighted
                      ? '-mx-3 my-1 rounded-xl border border-blue-500/65 bg-blue-500/[0.09] px-3 shadow-[0_0_0_1px_rgba(59,130,246,0.18)] dark:border-blue-500/75 dark:bg-blue-500/[0.15] dark:shadow-[0_0_0_1px_rgba(59,130,246,0.28)]'
                      : 'border-b border-[var(--line)] last:border-b-0'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <UserAvatar
                        name={cus.company || cus.name}
                        src={cus.avatarUrl}
                        customerId={cus.id}
                        size="md"
                        className="mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2">
                          <span className="font-semibold text-[var(--ink)]">
                            {cus.company || cus.name}
                          </span>
                          {cus.company && <span className="text-[var(--muted)]">{cus.name}</span>}
                        <span
                          className={`font-medium ${
                            cus.accessStatus === 'active'
                              ? 'text-emerald-700 dark:text-[#4fdc9f]'
                              : cus.accessStatus === 'disabled'
                                ? 'text-rose-700 dark:text-[#ff7a8a]'
                                : cus.id === fallbackId || cus.id.startsWith('cus-test-loc-')
                                  ? 'text-blue-700 dark:text-blue-300'
                                  : 'text-amber-700 dark:text-[#f3ad66]'
                          }`}
                        >
                          · {CUSTOMER_ACCESS_LABELS[cus.accessStatus]}
                          {((cus.id === fallbackId && fallbackIsTest) ||
                            cus.id.startsWith('cus-test-loc-')) && (
                            <span className="ml-1.5 text-blue-700 dark:text-blue-300">
                              · Client de test
                            </span>
                          )}
                        </span>
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--muted)]">
                        <span className="inline-flex items-center gap-1">
                          {cus.email}
                          {cus.emailVerified && (
                            <MailCheck
                              className="h-3 w-3 text-emerald-600 dark:text-[#4fdc9f]"
                              aria-label="E-mail vérifié"
                            />
                          )}
                        </span>
                        {cus.phone && <span>· {cus.phone}</span>}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--ink-soft)]">
                        {counts.orders} commande{counts.orders > 1 ? 's' : ''} · {counts.quotes}{' '}
                        estimation{counts.quotes > 1 ? 's' : ''}
                        {cus.accessStatus === 'active' && cus.activatedAt && (
                          <span className="text-[var(--muted)]">
                            {' '}
                            · activé le {formatDateShort(cus.activatedAt)}
                          </span>
                        )}
                        {cus.accessStatus === 'provisional' && cus.provisionalExpiresAt && (
                          <span className="text-[var(--muted)]">
                            {' '}
                            · lien jusqu’au {formatDateShort(cus.provisionalExpiresAt)}
                          </span>
                        )}
                        {cus.accessStatus === 'disabled' && cus.disabledReason && (
                          <span className="text-rose-700 dark:text-[#ff7a8a]">
                            {' '}
                            · {cus.disabledReason}
                          </span>
                        )}
                      </p>
                    </div>
                    </div>

                    {canRoleAccessCustomerPortalOrLink(role, cus.accessStatus) && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopy(cus)}
                          title="Copier le lien d’accès sécurisé"
                          className="obs-btn rounded-full px-2.5 py-1.5 text-[11px] font-medium"
                        >
                          {copiedId === cus.id ? (
                            <Check className="h-3 w-3 text-emerald-600 dark:text-[#4fdc9f]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          Lien
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenClientPortal(cus.id);
                            onClose();
                          }}
                          title="Voir l’espace client"
                          className="obs-btn rounded-full px-2.5 py-1.5 text-[11px] font-medium"
                        >
                          {cus.accessStatus === 'active' ? (
                            <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-[#4fdc9f]" />
                          ) : (
                            <ExternalLink className="h-3 w-3" />
                          )}
                          Espace
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SlideOver>
  );
}
