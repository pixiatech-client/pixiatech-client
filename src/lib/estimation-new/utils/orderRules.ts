import type {
  Order,
  OrderCounts,
  OrderFilters,
  OrderStage,
  OrderStatus,
  PaymentStatus,
  PermissionKey,
  PermissionMatrix,
  RedactedOrder,
  Role,
} from '@/lib/estimation-new/types';

export const STATUS_LABELS: Record<OrderStatus, string> = {
  en_attente: 'En attente',
  traitee: 'Traitée',
  en_preparation: 'En préparation',
  prete: 'Prête',
  recuperee: 'Récupérée',
  livree_entrepot: 'Livrée à l’entrepôt',
  livree_client: 'Livrée au client',
};

export const STAGE_LABELS: Record<OrderStage, string> = {
  en_attente: 'En attente',
  traitee: 'Traitées',
  fournisseur: 'Chez le fournisseur',
  transitaire: 'Chez le transitaire',
  entrepot: 'À l’entrepôt',
  archivees: 'Archivées',
};

export const ROLE_LABELS: Record<Role, string> = {
  administrateur: 'Administrateur',
  commercial: 'Commercial',
  fournisseur: 'Fournisseur',
  transitaire: 'Transitaire',
  entrepot: 'Entrepôt',
  client: 'Client',
};

export function getStageForStatus(status: OrderStatus): OrderStage {
  switch (status) {
    case 'en_attente':
      return 'en_attente';
    case 'traitee':
      return 'traitee';
    case 'en_preparation':
    case 'prete':
      return 'fournisseur';
    case 'recuperee':
      return 'transitaire';
    case 'livree_entrepot':
      return 'entrepot';
    case 'livree_client':
      return 'archivees';
  }
}

export function getStatusDisplayLabel(order: Pick<Order, 'status' | 'receivedAtWarehouse'>): string {
  if (order.status === 'livree_client') {
    return 'Livrée au client';
  }
  if (order.status === 'livree_entrepot') {
    return order.receivedAtWarehouse ? 'Livrée à l’entrepôt' : 'En attente de réception';
  }
  return STATUS_LABELS[order.status];
}

export function computePaymentStatus(
  order: Pick<Order, 'depositPaid' | 'balancePaid' | 'refunded'>,
): PaymentStatus {
  if (order.refunded) return 'remboursee';
  if (order.depositPaid && order.balancePaid) return 'payee';
  return 'a_payer';
}

export function isBalanceDueAtWarehouse(
  order: Pick<Order, 'status' | 'receivedAtWarehouse' | 'balancePaid' | 'refunded'>,
): boolean {
  return (
    order.status === 'livree_entrepot' &&
    order.receivedAtWarehouse &&
    !order.balancePaid &&
    !order.refunded
  );
}

/** Part B rule: client delivery cannot be launched until the 50% balance is confirmed paid. */
export function canLaunchClientDelivery(
  order: Pick<Order, 'status' | 'receivedAtWarehouse' | 'balancePaid' | 'refunded'>,
): boolean {
  return (
    order.status === 'livree_entrepot' &&
    order.receivedAtWarehouse &&
    order.balancePaid &&
    !order.refunded
  );
}

/** Part C.3 rule: permission shield icon is only shown before warehouse reception. */
export function shouldShowPermissionShield(
  order: Pick<Order, 'status'>,
): boolean {
  return (
    order.status === 'en_preparation' ||
    order.status === 'prete' ||
    order.status === 'recuperee'
  );
}

export function clonePermissionMatrix(matrix: PermissionMatrix): PermissionMatrix {
  return {
    fournisseur: { ...matrix.fournisseur },
    transitaire: { ...matrix.transitaire },
  };
}

export function computeEffectivePermissions(
  globalPerms: PermissionMatrix,
  orderException: PermissionMatrix | null,
): PermissionMatrix {
  if (orderException) {
    return clonePermissionMatrix(orderException);
  }
  return clonePermissionMatrix(globalPerms);
}

/** Scope orders strictly by role & actor identity before BOTH list filtering and count calculation. */
export function scopeOrdersByRole(
  orders: ReadonlyArray<Order>,
  role: Role,
  actorId?: string | null,
): Order[] {
  switch (role) {
    case 'administrateur':
    case 'commercial':
      return [...orders];
    case 'entrepot':
      return orders.filter(
        (o) =>
          o.status === 'recuperee' ||
          o.status === 'livree_entrepot' ||
          o.status === 'livree_client',
      );
    case 'fournisseur': {
      const targetSupplier = actorId ?? '';
      return orders.filter(
        (o) =>
          o.supplierId === targetSupplier &&
          (o.status === 'en_preparation' ||
            o.status === 'prete' ||
            o.status === 'recuperee' ||
            o.status === 'livree_entrepot' ||
            o.status === 'livree_client'),
      );
    }
    case 'transitaire': {
      const targetForwarder = actorId ?? '';
      return orders.filter(
        (o) =>
          o.forwarderId === targetForwarder &&
          (o.status === 'prete' ||
            o.status === 'recuperee' ||
            o.status === 'livree_entrepot' ||
            o.status === 'livree_client'),
      );
    }
    case 'client': {
      const targetClient = actorId ?? '';
      return orders.filter((o) => o.clientId === targetClient);
    }
  }
}

export function computeOrderCounts(roleScopedOrders: ReadonlyArray<Order>, role: Role): OrderCounts {
  const counts: OrderCounts = {
    total: roleScopedOrders.length,
    stages: {
      en_attente: 0,
      traitee: 0,
      fournisseur: 0,
      transitaire: 0,
      entrepot: 0,
      archivees: 0,
    },
    details: {
      non_traitee: 0,
      a_transmettre: 0,
      a_preparer: 0,
      prete: 0,
      recuperee: 0,
      en_attente_reception: 0,
      recue: 0,
      livree_entrepot: 0,
      livree_client: 0,
      solde_a_encaisser: 0,
    },
    payments: {
      payee: 0,
      a_payer: 0,
      remboursee: 0,
    },
    a_traiter: 0,
  };

  for (const order of roleScopedOrders) {
    const stage = getStageForStatus(order.status);
    counts.stages[stage] += 1;

    if (order.status === 'en_attente') counts.details.non_traitee += 1;
    if (order.status === 'traitee') counts.details.a_transmettre += 1;
    if (order.status === 'en_preparation') counts.details.a_preparer += 1;
    if (order.status === 'prete') counts.details.prete += 1;
    if (order.status === 'recuperee') counts.details.recuperee += 1;
    if (order.status === 'livree_entrepot') {
      counts.details.livree_entrepot += 1;
      if (order.receivedAtWarehouse) {
        counts.details.recue += 1;
      } else {
        counts.details.en_attente_reception += 1;
      }
      if (isBalanceDueAtWarehouse(order)) {
        counts.details.solde_a_encaisser += 1;
      }
    }
    if (order.status === 'livree_client') {
      counts.details.livree_client += 1;
    }

    // For supplier, "Archivées" card tracks orders already handed off or delivered.
    if (
      role === 'fournisseur' &&
      (order.status === 'recuperee' ||
        order.status === 'livree_entrepot' ||
        order.status === 'livree_client')
    ) {
      counts.stages.archivees =
        roleScopedOrders.filter(
          (o) =>
            o.status === 'recuperee' ||
            o.status === 'livree_entrepot' ||
            o.status === 'livree_client',
        ).length;
    }

    const pStatus = computePaymentStatus(order);
    counts.payments[pStatus] += 1;

    if (order.issueFlag) counts.a_traiter += 1;
  }

  return counts;
}

export function applyOrderFilters(
  roleScopedOrders: ReadonlyArray<Order>,
  role: Role,
  filters: OrderFilters,
): Order[] {
  return roleScopedOrders.filter((order) => {
    const stage = getStageForStatus(order.status);

    if (filters.stage && filters.stage !== 'toutes') {
      if (role === 'fournisseur' && filters.stage === 'archivees') {
        const isSupplierArchived =
          order.status === 'recuperee' ||
          order.status === 'livree_entrepot' ||
          order.status === 'livree_client';
        if (!isSupplierArchived) return false;
      } else if (stage !== filters.stage) {
        return false;
      }
    }

    if (filters.subStatus) {
      switch (filters.subStatus) {
        case 'non_traitee':
          if (order.status !== 'en_attente') return false;
          break;
        case 'a_transmettre':
          if (order.status !== 'traitee') return false;
          break;
        case 'a_preparer':
          if (order.status !== 'en_preparation') return false;
          break;
        case 'prete':
          if (order.status !== 'prete') return false;
          break;
        case 'recuperee':
          if (order.status !== 'recuperee') return false;
          break;
        case 'en_attente_reception':
          if (order.status !== 'livree_entrepot' || order.receivedAtWarehouse) return false;
          break;
        case 'recue':
          if (order.status !== 'livree_entrepot' || !order.receivedAtWarehouse) return false;
          break;
        case 'livree_entrepot':
          if (order.status !== 'livree_entrepot') return false;
          break;
        case 'livree_client':
          if (order.status !== 'livree_client') return false;
          break;
      }
    }

    if (filters.payment) {
      if (computePaymentStatus(order) !== filters.payment) return false;
    }

    if (filters.issue) {
      if (!order.issueFlag) return false;
    }

    if (filters.balanceDue) {
      if (!isBalanceDueAtWarehouse(order)) return false;
    }

    if (filters.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      const haystacks = [
        order.reference,
        order.clientName,
        order.supplierName ?? '',
        order.forwarderName ?? '',
        ...order.products.map((p) => p.name),
      ];
      if (!haystacks.some((h) => h.toLowerCase().includes(q))) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Strictly strips fields on the server according to role and effective permissions.
 * - History/traceability is NEVER sent to non-admin roles.
 * - Supplier NEVER sees sale price (totalHT/totalTTC) and only sees clientName/address/products/etc. if permitted.
 * - Forwarder is gated identically against its own effective permission column.
 */
export function redactOrderForRole(
  order: Order,
  role: Role,
  globalPerms: PermissionMatrix,
): RedactedOrder {
  const effective = computeEffectivePermissions(globalPerms, order.permissionException);
  const paymentStatus = computePaymentStatus(order);
  const base: RedactedOrder = {
    id: order.id,
    reference: order.reference,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    status: order.status,
    statusLabel: getStatusDisplayLabel(order),
    stage: getStageForStatus(order.status),
    receivedAtWarehouse: order.receivedAtWarehouse,
    receivedAtWarehouseAt: order.receivedAtWarehouseAt ?? null,
    deliveredToClientAt: order.deliveredToClientAt ?? null,
    supplierId: order.supplierId,
    supplierName: order.supplierName,
    forwarderId: order.forwarderId,
    forwarderName: order.forwarderName,
    issueFlag: order.issueFlag,
    issueReason: order.issueReason ?? null,
    showPermissionShield:
      (role === 'administrateur' || role === 'commercial') && shouldShowPermissionShield(order),
    redactedFields: [],
  };

  if (role === 'administrateur' || role === 'commercial') {
    return {
      ...base,
      clientId: order.clientId,
      clientName: order.clientName,
      clientAddress: order.clientAddress,
      deliveryNotes: order.deliveryNotes,
      plannedPickupDate: order.plannedPickupDate,
      plannedDeliveryDate: order.plannedDeliveryDate,
      products: order.products,
      photos: order.photos,
      sitePhoto: order.sitePhoto,
      supplierInstructions: order.supplierInstructions,
      totalHT: order.totalHT,
      tvaRate: order.tvaRate,
      totalTTC: order.totalTTC,
      purchasePrice: order.purchasePrice,
      depositPaid: order.depositPaid,
      balancePaid: order.balancePaid,
      refunded: order.refunded,
      paymentStatus,
      canLaunchDelivery: canLaunchClientDelivery(order),
      hasPermissionException: order.permissionException !== null,
      effectivePermissions: effective,
      permissionException: order.permissionException,
      // History/traceability strictly reserved for administrateur
      ...(role === 'administrateur' ? { history: order.history } : {}),
    };
  }

  if (role === 'fournisseur' || role === 'transitaire') {
    const perms = effective[role];
    const redacted: PermissionKey[] = [];
    const result: RedactedOrder = { ...base };

    if (perms.client) {
      result.clientId = order.clientId;
      result.clientName = order.clientName;
    } else {
      redacted.push('client');
    }

    if (perms.adresse) {
      result.clientAddress = order.clientAddress;
    } else {
      redacted.push('adresse');
    }

    if (perms.produits) {
      // Never expose sale unit prices to supplier/forwarder
      result.products = order.products.map((p) => ({
        ...p,
        unitPriceHT: 0,
      }));
    } else {
      redacted.push('produits');
    }

    if (perms.photos) {
      result.photos = order.photos;
    } else {
      redacted.push('photos');
    }

    if (perms.prix_achat) {
      result.purchasePrice = order.purchasePrice;
    } else {
      redacted.push('prix_achat');
    }

    if (perms.delais) {
      result.plannedPickupDate = order.plannedPickupDate;
      result.plannedDeliveryDate = order.plannedDeliveryDate;
    } else {
      redacted.push('delais');
    }

    if (perms.photo_site) {
      result.sitePhoto = order.sitePhoto;
    } else {
      redacted.push('photo_site');
    }

    if (perms.instructions_fournisseur) {
      result.supplierInstructions = order.supplierInstructions;
    } else {
      redacted.push('instructions_fournisseur');
    }

    result.deliveryNotes = order.deliveryNotes;
    // Sale prices (totalHT / totalTTC) and history are strictly omitted for supplier and forwarder.
    result.redactedFields = redacted;
    return result;
  }

  if (role === 'entrepot') {
    return {
      ...base,
      clientName: order.clientName,
      clientAddress: order.clientAddress,
      products: order.products.map((p) => ({ ...p, unitPriceHT: 0 })),
      plannedPickupDate: order.plannedPickupDate,
      plannedDeliveryDate: order.plannedDeliveryDate,
      deliveryNotes: order.deliveryNotes,
      sitePhoto: order.sitePhoto,
    };
  }

  // Client view: only own order summary, canonical status progression, and 50/50 payment tracking.
  return {
    ...base,
    clientId: order.clientId,
    clientName: order.clientName,
    clientAddress: order.clientAddress,
    products: order.products,
    photos: order.photos,
    plannedDeliveryDate: order.plannedDeliveryDate,
    totalHT: order.totalHT,
    tvaRate: order.tvaRate,
    totalTTC: order.totalTTC,
    depositPaid: order.depositPaid,
    balancePaid: order.balancePaid,
    refunded: order.refunded,
    paymentStatus,
    deliveryNotes: order.deliveryNotes,
  };
}
