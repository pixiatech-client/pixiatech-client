import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPdfDocumentModel,
  buildPdfFileName,
  sanitizePdfText,
} from './pdfDocumentModel';
import {createInitialPixiaTechData} from '../data/mockEstimations';
import type {Invoice} from '../types/estimation';

const seed = createInitialPixiaTechData();

test('sanitizePdfText replaces narrow no-break spaces, Unicode minus and smart quotes', () => {
  const input = '−4\u202F908,00\u00A0€ — L’écran\u00A0“Pro”';
  const out = sanitizePdfText(input);
  assert.equal(out, '-4 908,00 € - L\'écran "Pro"');
  assert.equal(out.includes('\u202F'), false);
  assert.equal(out.includes('\u00A0'), false);
  assert.equal(out.includes('\u2212'), false);
});

test('buildPdfFileName produces clean ASCII filenames', () => {
  assert.equal(buildPdfFileName('Facture', 'FAC-2026-0163'), 'Facture-FAC-2026-0163.pdf');
  assert.equal(buildPdfFileName('Bon préparation', 'CMD-2026/0157'), 'Bon-preparation-CMD-2026-0157.pdf');
  assert.equal(buildPdfFileName('Devis', 'EST-2026-0159'), 'Devis-EST-2026-0159.pdf');
});

test('quote/estimation model includes signature box, LED summary and client metadata', () => {
  const quote = seed.estimations.find((e) => !e.orderNumber && e.products.some((p) => p.category === 'dalle'));
  assert.ok(quote, 'expected a quote with LED dalle product');
  const customer = seed.customers.find((c) => c.id === quote.customerId) ?? null;

  const model = buildPdfDocumentModel({
    estimation: quote,
    customer,
    role: 'client',
  });

  assert.equal(model.kind, 'estimation');
  assert.equal(model.showSignatureBox, true);
  assert.ok(model.fileName.startsWith('Devis-'));
  assert.ok(model.productRows.some((row) => Boolean(row.ledSummary)));
  assert.ok(model.totals.some((t) => t.emphasis === 'grand'));
});

test('credit note (avoir) never produces a double minus sign even for negative stored amounts', () => {
  const baseOrder = seed.estimations[0];
  const avoir: Invoice = {
    id: 'inv-test-avoir',
    number: 'FAV-2026-9999',
    type: 'avoir',
    status: 'payee',
    issuedAt: '2026-12-10T10:00:00.000Z',
    amountHT: -4090,
    vatAmount: -818,
    amountTTC: -4908,
    label: 'Avoir commercial retour dalles',
    estimateVersion: 1,
    relatedInvoiceNumber: 'FAC-2026-0171',
  };

  const model = buildPdfDocumentModel({
    estimation: baseOrder,
    invoice: avoir,
    role: 'client',
  });

  assert.equal(model.kind, 'avoir');
  assert.equal(model.fileName, 'Avoir-FAV-2026-9999.pdf');
  assert.ok(model.invoicePrimaryRow);
  assert.equal(model.invoicePrimaryRow.isCredit, true);
  assert.equal(model.invoicePrimaryRow.amountTTC.includes('−-'), false);
  assert.equal(model.invoicePrimaryRow.amountTTC.includes('--'), false);
  assert.ok(model.invoicePrimaryRow.amountTTC.startsWith('−4'));
  for (const line of model.totals) {
    assert.equal(line.value.includes('−-'), false);
    assert.equal(line.value.includes('--'), false);
  }
});

test('supplier role strictly redacts client prices, billing address, and internal/client notes', () => {
  const order = seed.estimations.find((e) => Boolean(e.supplierId)) ?? seed.estimations[0];
  const supplier = seed.estimations.length ? undefined : undefined;
  const model = buildPdfDocumentModel({
    estimation: {
      ...order,
      clientNotes: 'SECRET CLIENT NOTE',
      sharePermissions: {
        destination: 'warehouse',
        supplier: {
          clientIdentity: false,
          deliveryAddress: false,
          products: true,
          productPhotos: false,
          purchasePriceHT: false,
          leadTimes: true,
          sitePhoto: false,
          supplierInstructions: true,
        },
        forwarder: {
          clientIdentity: false,
          deliveryAddress: false,
          products: true,
          productPhotos: false,
          purchasePriceHT: false,
          leadTimes: true,
          sitePhoto: false,
          supplierInstructions: false,
        },
      },
    },
    role: 'fournisseur',
    supplier,
  });

  assert.equal(model.kind, 'bon_preparation');
  assert.equal(model.isExternal, true);
  assert.equal(model.showSignatureBox, false);
  assert.equal(model.productColumns.some((c) => c.key === 'unitPrice'), false);
  assert.equal(model.productColumns.some((c) => c.key === 'discount'), false);
  assert.equal(model.productColumns.some((c) => c.key === 'total'), false);
  assert.equal(model.totals.length, 0);
  assert.notEqual(model.notesBody, 'SECRET CLIENT NOTE');
});

test('unpaid pending estimations (est-161, est-163) render as Devis/Estimation PDFs without CMD ref', () => {
  for (const id of ['est-161', 'est-163']) {
    const est = seed.estimations.find((e) => e.id === id);
    assert.ok(est, `expected ${id} in seed`);
    const customer = seed.customers.find((c) => c.id === est.customerId) ?? null;
    const model = buildPdfDocumentModel({estimation: est, customer, role: 'admin'});
    assert.equal(model.kind, 'estimation');
    assert.equal(model.reference, est.number);
    assert.equal(model.reference.startsWith('EST-'), true);
    assert.equal(model.fileName.startsWith('Devis-EST-'), true);
  }
});

test('partner PDF renders dedicated clientTechnicalInfo grouped by category; client PDF excludes it', () => {
  const order = seed.estimations.find((e) => Boolean(e.supplierId)) ?? seed.estimations[0];
  const customer = seed.customers.find((c) => c.id === order.customerId) ?? null;
  const shared = [
    {
      questionId: 'q-power-16a',
      sectionId: 'sec-power',
      sectionTitle: 'Alimentation électrique',
      label: 'Nombre de prises 16 A dédiées à proximité',
      checked: true,
      value: '3',
      unit: 'prises',
    },
    {
      questionId: 'q-access-parking',
      sectionId: 'sec-access',
      sectionTitle: 'Accès et logistique',
      label: 'Distance écran / tableau',
      checked: false,
      note: 'Prévoir câble 15 m',
    },
  ];

  const forwarderModel = buildPdfDocumentModel({
    estimation: {
      ...order,
      supplierNotes: '',
      sharedQuestionNotes: shared,
      sharePermissions: {
        destination: 'warehouse',
        supplier: {
          clientIdentity: false,
          deliveryAddress: false,
          products: true,
          productPhotos: false,
          purchasePriceHT: false,
          leadTimes: true,
          sitePhoto: false,
          supplierInstructions: false,
        },
        forwarder: {
          clientIdentity: false,
          deliveryAddress: false,
          products: true,
          productPhotos: false,
          purchasePriceHT: false,
          leadTimes: true,
          sitePhoto: false,
          supplierInstructions: false,
        },
      },
    },
    role: 'transitaire',
  });
  assert.equal(forwarderModel.notesBody, undefined);
  assert.equal(forwarderModel.clientTechnicalInfo?.length, 2);
  assert.equal(forwarderModel.clientTechnicalInfo?.[0].sectionTitle, 'Alimentation électrique');
  assert.equal(forwarderModel.clientTechnicalInfo?.[0].items[0].value, '3');
  assert.equal(forwarderModel.clientTechnicalInfo?.[0].items[0].unit, 'prises');
  assert.equal(forwarderModel.clientTechnicalInfo?.[1].sectionTitle, 'Accès et logistique');
  assert.equal(forwarderModel.clientTechnicalInfo?.[1].items[0].note, 'Prévoir câble 15 m');

  const clientModel = buildPdfDocumentModel({
    estimation: {
      ...order,
      clientNotes: '',
      sharedQuestionNotes: shared,
    },
    customer,
    role: 'client',
  });
  assert.equal(clientModel.clientTechnicalInfo, undefined);
  assert.equal(clientModel.notesBody, undefined);
});
