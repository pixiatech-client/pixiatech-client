'use client';

import {
  ArrowLeftRight,
  Ban,
  BadgeCheck,
  Clock3,
  Coins,
  FileWarning,
  Link2,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import {useEffect, useState, type CSSProperties} from 'react';
import {
  DOSSIER_GROUP_META,
  DOSSIER_GROUP_ORDER,
  PAYMENT_GROUP_META,
  PAYMENT_GROUP_ORDER,
  type DossierGroupStatus,
  type PaymentGroupStatus,
} from '@/lib/estimation-new/shared/pendingStatuses';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';

export type ExtendableGroupKey = 'paiement' | 'dossier' | null;

export function PaymentStatusIcon({
  status,
  className = 'h-3 w-3 shrink-0',
}: {
  status: PaymentGroupStatus;
  className?: string;
}) {
  switch (status) {
    case 'a_envoyer':
      return <Send className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'lien_envoye':
      return <Link2 className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'paiement_declare':
      return <Clock3 className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'acompte_encaisse':
      return <Coins className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'paye_totalite':
      return <BadgeCheck className={className} strokeWidth={1.9} aria-hidden="true" />;
  }
}

export function DossierStatusIcon({
  status,
  className = 'h-3 w-3 shrink-0',
}: {
  status: DossierGroupStatus;
  className?: string;
}) {
  switch (status) {
    case 'devis_expire':
      return <FileWarning className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'validation_admin_requise':
      return <ShieldAlert className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'transfert_demande':
      return <ArrowLeftRight className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'annule_client':
      return <Ban className={className} strokeWidth={1.9} aria-hidden="true" />;
  }
}

export function getSubduedPillVars(
  meta: {rgb: string; textDark: string; textLight: string},
  active = false,
): CSSProperties {
  return {
    '--sub-rgb': meta.rgb,
    '--sub-text-dark': meta.textDark,
    '--sub-text-light': meta.textLight,
    '--sub-bg-alpha': active ? '0.24' : '0.15',
    '--sub-bd-alpha': active ? '0.68' : '0.40',
  } as CSSProperties;
}

interface ExtendableStatusBarProps {
  paymentCounts: Record<PaymentGroupStatus, number>;
  dossierCounts: Record<DossierGroupStatus, number>;
  activePaymentFilter: PaymentGroupStatus | null;
  activeDossierFilter: DossierGroupStatus | null;
  onTogglePaymentFilter: (status: PaymentGroupStatus) => void;
  onToggleDossierFilter: (status: DossierGroupStatus) => void;
  onClearAll: () => void;
  tabIndex?: number;
}

export function ExtendableStatusBar({
  paymentCounts,
  dossierCounts,
  activePaymentFilter,
  activeDossierFilter,
  onTogglePaymentFilter,
  onToggleDossierFilter,
  onClearAll,
  tabIndex = 0,
}: ExtendableStatusBarProps) {
  const {t, tl} = useAppLang();
  const [openGroup, setOpenGroup] = useState<ExtendableGroupKey>(null);

  // Close drawer with Escape when focused inside
  useEffect(() => {
    if (!openGroup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenGroup(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openGroup]);

  const toggleGroup = (group: 'paiement' | 'dossier') => {
    setOpenGroup((prev) => (prev === group ? null : group));
  };

  const hasAnyFilter = Boolean(activePaymentFilter || activeDossierFilter);
  const totalDossierActive = Object.values(dossierCounts).reduce((a, b) => a + b, 0);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Compact rounded black capsule that smoothly stretches to the right on click */}
      <div
        role="group"
        aria-label="Filtres de statuts extensibles"
        data-open={openGroup ? 'true' : 'false'}
        className="ext-status-bar inline-flex max-w-full items-center rounded-2xl border p-1"
      >
        {/* Two primary resting buttons */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            tabIndex={tabIndex}
            aria-expanded={openGroup === 'paiement'}
            onClick={() => toggleGroup('paiement')}
            className={`ext-status-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[11.5px] font-medium whitespace-nowrap ${
              openGroup === 'paiement' ? 'is-open' : ''
            } ${activePaymentFilter ? 'has-filter' : ''}`}
          >
            <Coins className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
            <span>{t.paymentGroup}</span>
            {activePaymentFilter && (
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{backgroundColor: `rgb(${PAYMENT_GROUP_META[activePaymentFilter].rgb})`}}
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            tabIndex={tabIndex}
            aria-expanded={openGroup === 'dossier'}
            onClick={() => toggleGroup('dossier')}
            className={`ext-status-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[11.5px] font-medium whitespace-nowrap ${
              openGroup === 'dossier' ? 'is-open' : ''
            } ${activeDossierFilter ? 'has-filter' : ''}`}
          >
            <FileWarning className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
            <span>{t.dossierGroup}</span>
            {activeDossierFilter ? (
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{backgroundColor: `rgb(${DOSSIER_GROUP_META[activeDossierFilter].rgb})`}}
                aria-hidden="true"
              />
            ) : totalDossierActive > 0 ? (
              <span className="font-mono text-[10px] font-semibold opacity-65 tabular-nums">
                {totalDossierActive}
              </span>
            ) : null}
          </button>
        </div>

        {/* Expanding drawer to the right — only one group open at a time */}
        <div
          className={`ext-status-drawer ${openGroup ? 'is-open' : ''}`}
          aria-hidden={!openGroup}
        >
          <div className="ext-status-drawer__clip">
            <div className="flex items-center gap-1.5 pl-2 pr-1">
              <span
                aria-hidden="true"
                className="mr-0.5 h-4 w-px shrink-0 bg-slate-900/12 dark:bg-white/12"
              />
              {openGroup === 'paiement' &&
                PAYMENT_GROUP_ORDER.map((status) => {
                  const meta = PAYMENT_GROUP_META[status];
                  const active = activePaymentFilter === status;
                  const count = paymentCounts[status] ?? 0;
                  return (
                    <button
                      key={status}
                      type="button"
                      tabIndex={openGroup === 'paiement' ? tabIndex : -1}
                      aria-pressed={active}
                      title={meta.description}
                      onClick={() => onTogglePaymentFilter(status)}
                      style={getSubduedPillVars(meta, active)}
                      className={`subdued-status-pill inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap transition-all duration-150 ${
                        active ? 'ring-1 ring-white/15' : 'hover:brightness-110'
                      }`}
                    >
                      <PaymentStatusIcon status={status} className="h-3 w-3 shrink-0" />
                      <span>{tl(meta.label)}</span>
                      <span className="font-mono text-[10.5px] font-semibold tabular-nums opacity-90">
                        {count}
                      </span>
                    </button>
                  );
                })}

              {openGroup === 'dossier' &&
                DOSSIER_GROUP_ORDER.map((status) => {
                  const meta = DOSSIER_GROUP_META[status];
                  const active = activeDossierFilter === status;
                  const count = dossierCounts[status] ?? 0;
                  return (
                    <button
                      key={status}
                      type="button"
                      tabIndex={openGroup === 'dossier' ? tabIndex : -1}
                      aria-pressed={active}
                      title={meta.description}
                      onClick={() => onToggleDossierFilter(status)}
                      style={getSubduedPillVars(meta, active)}
                      className={`subdued-status-pill inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap transition-all duration-150 ${
                        active ? 'ring-1 ring-white/15' : 'hover:brightness-110'
                      }`}
                    >
                      <DossierStatusIcon status={status} className="h-3 w-3 shrink-0" />
                      <span>{tl(meta.label)}</span>
                      <span className="font-mono text-[10.5px] font-semibold tabular-nums opacity-90">
                        {count}
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      </div>

      {/* Show active filters inline even when the bar is folded back */}
      {!openGroup && hasAnyFilter && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activePaymentFilter && (
            <button
              type="button"
              tabIndex={tabIndex}
              onClick={() => onTogglePaymentFilter(activePaymentFilter)}
              style={getSubduedPillVars(PAYMENT_GROUP_META[activePaymentFilter], true)}
              className="subdued-status-pill inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap"
            >
              <PaymentStatusIcon status={activePaymentFilter} />
              <span>{tl(PAYMENT_GROUP_META[activePaymentFilter].label)}</span>
              <span className="font-mono text-[10.5px] font-semibold tabular-nums">
                {paymentCounts[activePaymentFilter] ?? 0}
              </span>
              <X className="h-3 w-3 opacity-75" aria-hidden="true" />
            </button>
          )}
          {activeDossierFilter && (
            <button
              type="button"
              tabIndex={tabIndex}
              onClick={() => onToggleDossierFilter(activeDossierFilter)}
              style={getSubduedPillVars(DOSSIER_GROUP_META[activeDossierFilter], true)}
              className="subdued-status-pill inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap"
            >
              <DossierStatusIcon status={activeDossierFilter} />
              <span>{tl(DOSSIER_GROUP_META[activeDossierFilter].label)}</span>
              <span className="font-mono text-[10.5px] font-semibold tabular-nums">
                {dossierCounts[activeDossierFilter] ?? 0}
              </span>
              <X className="h-3 w-3 opacity-75" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {hasAnyFilter && (
        <button
          type="button"
          tabIndex={tabIndex}
          onClick={onClearAll}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-[var(--muted)] transition-colors hover:bg-slate-900/[0.06] hover:text-[var(--ink)] dark:hover:bg-white/[0.06]"
        >
          <X className="h-3 w-3" aria-hidden="true" />
          <span>{t.resetFilters}</span>
        </button>
      )}
    </div>
  );
}
