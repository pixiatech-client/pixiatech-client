'use client';

import type { OrderCounts, OrderFilters, OrderStage, PaymentStatus, Role } from '@/lib/estimation-new/types';

interface StatusCardsBarProps {
  role: Role;
  counts: OrderCounts;
  filters: OrderFilters;
  onToggleStage: (stage: OrderStage) => void;
  onToggleSubStatus: (subStatus: NonNullable<OrderFilters['subStatus']>) => void;
  onTogglePayment: (payment: PaymentStatus) => void;
  onToggleIssue: () => void;
  onToggleBalanceDue: () => void;
}

interface StatCardProps {
  label: string;
  count: number;
  active: boolean;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'accent';
  onClick: () => void;
  testId?: string;
}

function StatCard({ label, count, active, tone = 'default', onClick, testId }: StatCardProps) {
  const toneStyles: Record<NonNullable<StatCardProps['tone']>, { active: string; count: string }> = {
    default: {
      active: 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E3A8A]',
      count: 'text-[#0F172A]',
    },
    accent: {
      active: 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1E3A8A]',
      count: 'text-[#1D4ED8]',
    },
    success: {
      active: 'border-[#15803D] bg-[#F0FDF4] text-[#14532D]',
      count: 'text-[#15803D]',
    },
    warning: {
      active: 'border-[#B45309] bg-[#FFFBEB] text-[#78350F]',
      count: 'text-[#B45309]',
    },
    danger: {
      active: 'border-[#B91C1C] bg-[#FEF2F2] text-[#7F1D1D]',
      count: 'text-[#B91C1C]',
    },
  };

  const styles = toneStyles[tone];

  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={active}
      onClick={onClick}
      className={`group flex min-w-[120px] flex-col items-start justify-between gap-1 rounded-md border px-3.5 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-1 ${
        active
          ? styles.active
          : 'border-[#E2E6EC] bg-white text-[#475569] hover:border-[#CBD5E1] hover:bg-[#F8FAFC]'
      }`}
    >
      <span className="text-xs font-medium leading-tight whitespace-nowrap">{label}</span>
      <span
        className={`font-mono text-xl font-semibold leading-none tabular-nums ${
          active ? '' : styles.count
        }`}
      >
        {count}
      </span>
    </button>
  );
}

export function StatusCardsBar({
  role,
  counts,
  filters,
  onToggleStage,
  onToggleSubStatus,
  onTogglePayment,
  onToggleIssue,
  onToggleBalanceDue,
}: StatusCardsBarProps) {
  if (role === 'fournisseur') {
    return (
      <section aria-label="Compteurs fournisseur" className="flex flex-wrap gap-2.5">
        <StatCard
          label="À préparer"
          count={counts.details.a_preparer}
          active={filters.subStatus === 'a_preparer'}
          tone="warning"
          onClick={() => onToggleSubStatus('a_preparer')}
          testId="card-supplier-a-preparer"
        />
        <StatCard
          label="Prêtes"
          count={counts.details.prete}
          active={filters.subStatus === 'prete'}
          tone="success"
          onClick={() => onToggleSubStatus('prete')}
          testId="card-supplier-prete"
        />
        <StatCard
          label="Archivées"
          count={counts.stages.archivees}
          active={filters.stage === 'archivees'}
          tone="default"
          onClick={() => onToggleStage('archivees')}
          testId="card-supplier-archivees"
        />
      </section>
    );
  }

  if (role === 'transitaire') {
    return (
      <section aria-label="Compteurs transitaire" className="flex flex-wrap gap-2.5">
        <StatCard
          label="Prêtes à récupérer"
          count={counts.details.prete}
          active={filters.subStatus === 'prete'}
          tone="warning"
          onClick={() => onToggleSubStatus('prete')}
          testId="card-forwarder-prete"
        />
        <StatCard
          label="Récupérées"
          count={counts.details.recuperee}
          active={filters.subStatus === 'recuperee'}
          tone="accent"
          onClick={() => onToggleSubStatus('recuperee')}
          testId="card-forwarder-recuperee"
        />
        <StatCard
          label="Livrées à l’entrepôt"
          count={counts.details.livree_entrepot}
          active={filters.subStatus === 'livree_entrepot'}
          tone="default"
          onClick={() => onToggleSubStatus('livree_entrepot')}
          testId="card-forwarder-entrepot"
        />
        <StatCard
          label="Archivées"
          count={counts.details.livree_client}
          active={filters.subStatus === 'livree_client'}
          tone="success"
          onClick={() => onToggleSubStatus('livree_client')}
          testId="card-forwarder-archivees"
        />
      </section>
    );
  }

  if (role !== 'administrateur' && role !== 'commercial') {
    return null;
  }

  const stageCards: Array<{ stage: OrderStage; label: string; count: number; testId: string }> = [
    { stage: 'en_attente', label: 'En attente', count: counts.stages.en_attente, testId: 'card-stage-en_attente' },
    { stage: 'traitee', label: 'Traitées', count: counts.stages.traitee, testId: 'card-stage-traitee' },
    { stage: 'fournisseur', label: 'Chez le fournisseur', count: counts.stages.fournisseur, testId: 'card-stage-fournisseur' },
    { stage: 'transitaire', label: 'Chez le transitaire', count: counts.stages.transitaire, testId: 'card-stage-transitaire' },
    { stage: 'entrepot', label: 'À l’entrepôt', count: counts.stages.entrepot, testId: 'card-stage-entrepot' },
    { stage: 'archivees', label: 'Archivées', count: counts.stages.archivees, testId: 'card-stage-archivees' },
  ];

  const renderDetailCards = () => {
    switch (filters.stage) {
      case 'en_attente':
        return (
          <StatCard
            label="Non traitées"
            count={counts.details.non_traitee}
            active={filters.subStatus === 'non_traitee'}
            tone="warning"
            onClick={() => onToggleSubStatus('non_traitee')}
            testId="card-detail-non_traitee"
          />
        );
      case 'traitee':
        return (
          <StatCard
            label="Prêtes à transmettre"
            count={counts.details.a_transmettre}
            active={filters.subStatus === 'a_transmettre'}
            tone="accent"
            onClick={() => onToggleSubStatus('a_transmettre')}
            testId="card-detail-a_transmettre"
          />
        );
      case 'fournisseur':
        return (
          <>
            <StatCard
              label="À préparer"
              count={counts.details.a_preparer}
              active={filters.subStatus === 'a_preparer'}
              tone="warning"
              onClick={() => onToggleSubStatus('a_preparer')}
              testId="card-detail-a_preparer"
            />
            <StatCard
              label="Prêtes"
              count={counts.details.prete}
              active={filters.subStatus === 'prete'}
              tone="success"
              onClick={() => onToggleSubStatus('prete')}
              testId="card-detail-prete"
            />
          </>
        );
      case 'transitaire':
        return (
          <StatCard
            label="Récupérées"
            count={counts.details.recuperee}
            active={filters.subStatus === 'recuperee'}
            tone="accent"
            onClick={() => onToggleSubStatus('recuperee')}
            testId="card-detail-recuperee"
          />
        );
      case 'entrepot':
        return (
          <>
            <StatCard
              label="En attente de réception"
              count={counts.details.en_attente_reception}
              active={filters.subStatus === 'en_attente_reception'}
              tone="warning"
              onClick={() => onToggleSubStatus('en_attente_reception')}
              testId="card-detail-en_attente_reception"
            />
            <StatCard
              label="Reçues"
              count={counts.details.recue}
              active={filters.subStatus === 'recue'}
              tone="success"
              onClick={() => onToggleSubStatus('recue')}
              testId="card-detail-recue"
            />
            <StatCard
              label="Solde à encaisser"
              count={counts.details.solde_a_encaisser}
              active={Boolean(filters.balanceDue)}
              tone="danger"
              onClick={onToggleBalanceDue}
              testId="card-detail-solde_a_encaisser"
            />
          </>
        );
      case 'archivees':
        return (
          <StatCard
            label="Livrées au client"
            count={counts.details.livree_client}
            active={filters.subStatus === 'livree_client'}
            tone="success"
            onClick={() => onToggleSubStatus('livree_client')}
            testId="card-detail-livree_client"
          />
        );
      default:
        return (
          <>
            <StatCard
              label="Non traitées"
              count={counts.details.non_traitee}
              active={filters.subStatus === 'non_traitee'}
              onClick={() => onToggleSubStatus('non_traitee')}
              testId="card-detail-non_traitee"
            />
            <StatCard
              label="À préparer"
              count={counts.details.a_preparer}
              active={filters.subStatus === 'a_preparer'}
              onClick={() => onToggleSubStatus('a_preparer')}
              testId="card-detail-a_preparer"
            />
            <StatCard
              label="Prêtes"
              count={counts.details.prete}
              active={filters.subStatus === 'prete'}
              onClick={() => onToggleSubStatus('prete')}
              testId="card-detail-prete"
            />
            <StatCard
              label="En attente de réception"
              count={counts.details.en_attente_reception}
              active={filters.subStatus === 'en_attente_reception'}
              onClick={() => onToggleSubStatus('en_attente_reception')}
              testId="card-detail-en_attente_reception"
            />
            <StatCard
              label="Reçues"
              count={counts.details.recue}
              active={filters.subStatus === 'recue'}
              onClick={() => onToggleSubStatus('recue')}
              testId="card-detail-recue"
            />
            <StatCard
              label="Solde à encaisser"
              count={counts.details.solde_a_encaisser}
              active={Boolean(filters.balanceDue)}
              tone="warning"
              onClick={onToggleBalanceDue}
              testId="card-detail-solde_a_encaisser"
            />
          </>
        );
    }
  };

  return (
    <section aria-label="Cartes de statuts" className="space-y-2.5">
      {/* Row 1: Stage cards following tabs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {stageCards.map((card) => (
          <StatCard
            key={card.stage}
            label={card.label}
            count={card.count}
            active={filters.stage === card.stage}
            tone="accent"
            onClick={() => onToggleStage(card.stage)}
            testId={card.testId}
          />
        ))}
      </div>

      {/* Row 2: Contextual status detail cards + payment cards + À traiter alert card */}
      <div className="flex flex-wrap items-stretch gap-2.5">
        <div className="flex flex-wrap gap-2.5">{renderDetailCards()}</div>
        <div className="hidden lg:block w-px bg-[#E2E6EC] mx-0.5" aria-hidden="true" />
        <div className="flex flex-wrap gap-2.5">
          <StatCard
            label="Payées"
            count={counts.payments.payee}
            active={filters.payment === 'payee'}
            tone="success"
            onClick={() => onTogglePayment('payee')}
            testId="card-payment-payee"
          />
          <StatCard
            label="À payer"
            count={counts.payments.a_payer}
            active={filters.payment === 'a_payer'}
            tone="warning"
            onClick={() => onTogglePayment('a_payer')}
            testId="card-payment-a_payer"
          />
          <StatCard
            label="Remboursées"
            count={counts.payments.remboursee}
            active={filters.payment === 'remboursee'}
            tone="default"
            onClick={() => onTogglePayment('remboursee')}
            testId="card-payment-remboursee"
          />
          <StatCard
            label="À traiter"
            count={counts.a_traiter}
            active={Boolean(filters.issue)}
            tone="danger"
            onClick={onToggleIssue}
            testId="card-alert-a_traiter"
          />
        </div>
      </div>
    </section>
  );
}
