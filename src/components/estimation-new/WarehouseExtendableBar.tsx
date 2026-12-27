'use client';

import {
  BadgeCheck,
  Clock3,
  Coins,
  Link2,
  Package,
  PackageCheck,
  Send,
  Truck,
  X,
} from 'lucide-react';
import {useEffect, useState} from 'react';
import {
  BALANCE_GROUP_META,
  BALANCE_GROUP_ORDER,
  WAREHOUSE_DELIVERY_META,
  WAREHOUSE_DELIVERY_ORDER,
  type BalanceGroupStatus,
  type WarehouseDeliveryGroupStatus,
} from '@/lib/estimation-new/shared/warehouseRules';
import {getSubduedPillVars} from './ExtendableStatusBar';
import {useAppLang} from '@/lib/estimation-new/contexts/AppLanguageContext';

export type WarehouseExtendableGroupKey = 'solde' | 'livraison' | null;

export function BalanceStatusIcon({
  status,
  className = 'h-3 w-3 shrink-0',
}: {
  status: BalanceGroupStatus;
  className?: string;
}) {
  switch (status) {
    case 'a_envoyer':
      return <Send className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'lien_envoye':
      return <Link2 className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'paiement_declare':
      return <Clock3 className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'paye_totalite':
      return <BadgeCheck className={className} strokeWidth={1.9} aria-hidden="true" />;
  }
}

export function WarehouseDeliveryIcon({
  status,
  className = 'h-3 w-3 shrink-0',
}: {
  status: WarehouseDeliveryGroupStatus;
  className?: string;
}) {
  switch (status) {
    case 'a_preparer':
      return <Package className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'prete':
      return <PackageCheck className={className} strokeWidth={1.9} aria-hidden="true" />;
    case 'livree':
      return <Truck className={className} strokeWidth={1.9} aria-hidden="true" />;
  }
}

interface WarehouseExtendableBarProps {
  balanceCounts: Record<BalanceGroupStatus, number>;
  deliveryCounts: Record<WarehouseDeliveryGroupStatus, number>;
  activeBalanceFilter: BalanceGroupStatus | null;
  activeDeliveryFilter: WarehouseDeliveryGroupStatus | null;
  onToggleBalanceFilter: (status: BalanceGroupStatus) => void;
  onToggleDeliveryFilter: (status: WarehouseDeliveryGroupStatus) => void;
  onClearAll: () => void;
  tabIndex?: number;
}

export function WarehouseExtendableBar({
  balanceCounts,
  deliveryCounts,
  activeBalanceFilter,
  activeDeliveryFilter,
  onToggleBalanceFilter,
  onToggleDeliveryFilter,
  onClearAll,
  tabIndex = 0,
}: WarehouseExtendableBarProps) {
  const {t, tl} = useAppLang();
  const [openGroup, setOpenGroup] = useState<WarehouseExtendableGroupKey>(null);

  useEffect(() => {
    if (!openGroup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenGroup(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openGroup]);

  const toggleGroup = (group: 'solde' | 'livraison') => {
    setOpenGroup((prev) => (prev === group ? null : group));
  };

  const hasAnyFilter = Boolean(activeBalanceFilter || activeDeliveryFilter);
  const totalBalanceDue =
    (balanceCounts.a_envoyer ?? 0) +
    (balanceCounts.lien_envoye ?? 0) +
    (balanceCounts.paiement_declare ?? 0);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Filtres Entrepôt extensibles"
        data-open={openGroup ? 'true' : 'false'}
        className="ext-status-bar inline-flex max-w-full items-center rounded-2xl border p-1"
      >
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            tabIndex={tabIndex}
            aria-expanded={openGroup === 'solde'}
            onClick={() => toggleGroup('solde')}
            className={`ext-status-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[11.5px] font-medium whitespace-nowrap ${
              openGroup === 'solde' ? 'is-open' : ''
            } ${activeBalanceFilter ? 'has-filter' : ''}`}
          >
            <Coins className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
            <span>{t.balancePaymentGroup}</span>
            {activeBalanceFilter ? (
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{backgroundColor: `rgb(${BALANCE_GROUP_META[activeBalanceFilter].rgb})`}}
                aria-hidden="true"
              />
            ) : totalBalanceDue > 0 ? (
              <span className="font-mono text-[10px] font-semibold opacity-65 tabular-nums">
                {totalBalanceDue}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            tabIndex={tabIndex}
            aria-expanded={openGroup === 'livraison'}
            onClick={() => toggleGroup('livraison')}
            className={`ext-status-btn inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-[11.5px] font-medium whitespace-nowrap ${
              openGroup === 'livraison' ? 'is-open' : ''
            } ${activeDeliveryFilter ? 'has-filter' : ''}`}
          >
            <Truck className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
            <span>{t.deliveryGroup}</span>
            {activeDeliveryFilter && (
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: `rgb(${WAREHOUSE_DELIVERY_META[activeDeliveryFilter].rgb})`,
                }}
                aria-hidden="true"
              />
            )}
          </button>
        </div>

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
              {openGroup === 'solde' &&
                BALANCE_GROUP_ORDER.map((status) => {
                  const meta = BALANCE_GROUP_META[status];
                  const active = activeBalanceFilter === status;
                  const count = balanceCounts[status] ?? 0;
                  return (
                    <button
                      key={status}
                      type="button"
                      tabIndex={openGroup === 'solde' ? tabIndex : -1}
                      aria-pressed={active}
                      title={meta.description}
                      onClick={() => onToggleBalanceFilter(status)}
                      style={getSubduedPillVars(meta, active)}
                      className={`subdued-status-pill inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap transition-all duration-150 ${
                        active ? 'ring-1 ring-white/15' : 'hover:brightness-110'
                      }`}
                    >
                      <BalanceStatusIcon status={status} className="h-3 w-3 shrink-0" />
                      <span>{tl(meta.label)}</span>
                      <span className="font-mono text-[10.5px] font-semibold tabular-nums opacity-90">
                        {count}
                      </span>
                    </button>
                  );
                })}

              {openGroup === 'livraison' &&
                WAREHOUSE_DELIVERY_ORDER.map((status) => {
                  const meta = WAREHOUSE_DELIVERY_META[status];
                  const active = activeDeliveryFilter === status;
                  const count = deliveryCounts[status] ?? 0;
                  return (
                    <button
                      key={status}
                      type="button"
                      tabIndex={openGroup === 'livraison' ? tabIndex : -1}
                      aria-pressed={active}
                      title={meta.description}
                      onClick={() => onToggleDeliveryFilter(status)}
                      style={getSubduedPillVars(meta, active)}
                      className={`subdued-status-pill inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap transition-all duration-150 ${
                        active ? 'ring-1 ring-white/15' : 'hover:brightness-110'
                      }`}
                    >
                      <WarehouseDeliveryIcon status={status} className="h-3 w-3 shrink-0" />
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

      {!openGroup && hasAnyFilter && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeBalanceFilter && (
            <button
              type="button"
              tabIndex={tabIndex}
              onClick={() => onToggleBalanceFilter(activeBalanceFilter)}
              style={getSubduedPillVars(BALANCE_GROUP_META[activeBalanceFilter], true)}
              className="subdued-status-pill inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap"
            >
              <BalanceStatusIcon status={activeBalanceFilter} />
              <span>{tl(BALANCE_GROUP_META[activeBalanceFilter].label)}</span>
              <span className="font-mono text-[10.5px] font-semibold tabular-nums">
                {balanceCounts[activeBalanceFilter] ?? 0}
              </span>
              <X className="h-3 w-3 opacity-75" aria-hidden="true" />
            </button>
          )}
          {activeDeliveryFilter && (
            <button
              type="button"
              tabIndex={tabIndex}
              onClick={() => onToggleDeliveryFilter(activeDeliveryFilter)}
              style={getSubduedPillVars(WAREHOUSE_DELIVERY_META[activeDeliveryFilter], true)}
              className="subdued-status-pill inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium whitespace-nowrap"
            >
              <WarehouseDeliveryIcon status={activeDeliveryFilter} />
              <span>{tl(WAREHOUSE_DELIVERY_META[activeDeliveryFilter].label)}</span>
              <span className="font-mono text-[10.5px] font-semibold tabular-nums">
                {deliveryCounts[activeDeliveryFilter] ?? 0}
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
