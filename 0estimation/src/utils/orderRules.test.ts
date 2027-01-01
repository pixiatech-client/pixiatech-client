import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order, PermissionMatrix } from '../types';
import {
  applyOrderFilters,
  canLaunchClientDelivery,
  computeEffectivePermissions,
  computeOrderCounts,
  getStatusDisplayLabel,
  redactOrderForRole,
  scopeOrdersByRole,
  shouldShowPermissionShield,
} from './orderRules';

const baseGlobalPerms: PermissionMatrix = {
  fournisseur: {
    client: false,
    adresse: false,
    produits: true,
    photos: true,
    prix_achat: true,
    delais: true,
    photo_site: false,
    instructions_fournisseur: true,
  },
  transitaire: {
    client: false,
    adresse: true,
    produits: true,
    photos: false,
    prix_achat: false,
    delais: true,
    photo_site: true,
    instructions_fournisseur: false,
  },
};

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-1',
    reference: 'CMD-2026-001',
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-02T10:00:00Z',
    status: 'en_preparation',
    receivedAtWarehouse: false,
    clientId: 'CL-1',
    clientName: 'Maison Delacroix',
    clientAddress: '14 Rue de Rivoli, 75004 Paris',
    supplierId: 'SUP-1',
    supplierName: 'Atelier Nord Bois',
    forwarderId: 'TR-1',
    forwarderName: 'TransLog Express',
    deliveryNotes: 'Accès quai 2',
    plannedPickupDate: '2026-12-23',
    plannedDeliveryDate: '2026-12-27',
    products: [{ id: 'p1', name: 'Panneau chêne', sku: 'PCH-01', quantity: 10, unitPriceHT: 120 }],
    photos: ['/src/assets/images/produit_menuiserie_lot_1797864205048.jpg'],
    sitePhoto: '/src/assets/images/acces_chantier_livraison_1797864206202.jpg',
    supplierInstructions: 'Palette filmée double épaisseur',
    totalHT: 1200,
    tvaRate: 20,
    totalTTC: 1440,
    purchasePrice: 680,
    depositPaid: true,
    balancePaid: false,
    refunded: false,
    paymentStatus: 'a_payer',
    issueFlag: false,
    permissionException: null,
    history: [
      {
        id: 'h1',
        at: '2026-12-01T09:00:00Z',
        actorRole: 'administrateur',
        actorLabel: 'Administrateur',
        action: 'Création',
        details: 'Commande créée',
      },
    ],
    ...overrides,
  };
}

test('Part C.5: delivered orders display Livrée au client and never Livraison client', () => {
  const delivered = makeOrder({ status: 'livree_client', receivedAtWarehouse: true });
  assert.equal(getStatusDisplayLabel(delivered), 'Livrée au client');
  assert.equal(getStatusDisplayLabel(delivered).includes('Livraison client'), false);
});

test('Part B: 50% balance rule strictly gates client delivery launch', () => {
  const unpaid = makeOrder({
    status: 'livree_entrepot',
    receivedAtWarehouse: true,
    depositPaid: true,
    balancePaid: false,
  });
  const paid = makeOrder({
    status: 'livree_entrepot',
    receivedAtWarehouse: true,
    depositPaid: true,
    balancePaid: true,
  });
  const refunded = makeOrder({
    status: 'livree_entrepot',
    receivedAtWarehouse: true,
    depositPaid: true,
    balancePaid: true,
    refunded: true,
  });

  assert.equal(canLaunchClientDelivery(unpaid), false);
  assert.equal(canLaunchClientDelivery(paid), true);
  assert.equal(canLaunchClientDelivery(refunded), false);
});

test('Part C.3: permission shield is visible only before warehouse reception', () => {
  assert.equal(shouldShowPermissionShield({ status: 'en_preparation' }), true);
  assert.equal(shouldShowPermissionShield({ status: 'prete' }), true);
  assert.equal(shouldShowPermissionShield({ status: 'recuperee' }), true);
  assert.equal(shouldShowPermissionShield({ status: 'livree_entrepot' }), false);
  assert.equal(shouldShowPermissionShield({ status: 'livree_client' }), false);
  assert.equal(shouldShowPermissionShield({ status: 'en_attente' }), false);
});

test('Part A.7 & A.8: counts respect supplier and forwarder isolation identically to list filter', () => {
  const orders = [
    makeOrder({ id: '1', supplierId: 'SUP-1', forwarderId: 'TR-1', status: 'en_preparation' }),
    makeOrder({ id: '2', supplierId: 'SUP-1', forwarderId: 'TR-2', status: 'prete' }),
    makeOrder({ id: '3', supplierId: 'SUP-2', forwarderId: 'TR-1', status: 'recuperee' }),
    makeOrder({ id: '4', supplierId: 'SUP-1', forwarderId: 'TR-1', status: 'livree_client' }),
  ];

  const sup1Scoped = scopeOrdersByRole(orders, 'fournisseur', 'SUP-1');
  const sup1Counts = computeOrderCounts(sup1Scoped, 'fournisseur');
  assert.equal(sup1Scoped.length, 3);
  assert.equal(sup1Counts.details.a_preparer, 1);
  assert.equal(sup1Counts.details.prete, 1);
  assert.equal(sup1Counts.stages.archivees, 1);

  const tr1Scoped = scopeOrdersByRole(orders, 'transitaire', 'TR-1');
  const tr1Counts = computeOrderCounts(tr1Scoped, 'transitaire');
  assert.equal(tr1Scoped.length, 2);
  assert.equal(tr1Counts.details.recuperee, 1);
  assert.equal(tr1Counts.details.livree_client, 1);
});

test('Part B.4: solde_a_encaisser counts only received warehouse orders with unpaid balance', () => {
  const orders = [
    makeOrder({ id: '1', status: 'livree_entrepot', receivedAtWarehouse: false, balancePaid: false }),
    makeOrder({ id: '2', status: 'livree_entrepot', receivedAtWarehouse: true, balancePaid: false }),
    makeOrder({ id: '3', status: 'livree_entrepot', receivedAtWarehouse: true, balancePaid: true }),
    makeOrder({ id: '4', status: 'en_preparation', receivedAtWarehouse: false, balancePaid: false }),
  ];
  const counts = computeOrderCounts(orders, 'administrateur');
  assert.equal(counts.details.en_attente_reception, 1);
  assert.equal(counts.details.recue, 2);
  assert.equal(counts.details.solde_a_encaisser, 1);

  const filtered = applyOrderFilters(orders, 'administrateur', {
    stage: 'entrepot',
    balanceDue: true,
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '2');
});

test('Part D.6 & traceability: server redaction hides client name, sale price, and history for supplier', () => {
  const order = makeOrder();
  const supView = redactOrderForRole(order, 'fournisseur', baseGlobalPerms);
  assert.equal(supView.clientName, undefined);
  assert.equal(supView.clientAddress, undefined);
  assert.equal(supView.totalHT, undefined);
  assert.equal(supView.totalTTC, undefined);
  assert.equal(supView.history, undefined);
  assert.equal(supView.purchasePrice, 680);
  assert.equal(supView.products?.[0].unitPriceHT, 0);

  const comView = redactOrderForRole(order, 'commercial', baseGlobalPerms);
  assert.equal(comView.clientName, 'Maison Delacroix');
  assert.equal(comView.history, undefined);

  const adminView = redactOrderForRole(order, 'administrateur', baseGlobalPerms);
  assert.equal(adminView.history?.length, 1);
});

test('Part D.4 & D.5: isolated order permission exception overrides global settings without mutating them', () => {
  const exceptionMatrix: PermissionMatrix = {
    fournisseur: { ...baseGlobalPerms.fournisseur, client: true, prix_achat: false },
    transitaire: { ...baseGlobalPerms.transitaire },
  };
  const order = makeOrder({ permissionException: exceptionMatrix });
  const effective = computeEffectivePermissions(baseGlobalPerms, order.permissionException);
  assert.equal(effective.fournisseur.client, true);
  assert.equal(effective.fournisseur.prix_achat, false);
  // Global permissions remain untouched
  assert.equal(baseGlobalPerms.fournisseur.client, false);
  assert.equal(baseGlobalPerms.fournisseur.prix_achat, true);

  const supView = redactOrderForRole(order, 'fournisseur', baseGlobalPerms);
  assert.equal(supView.clientName, 'Maison Delacroix');
  assert.equal(supView.purchasePrice, undefined);
  assert.equal(supView.totalHT, undefined);
});
