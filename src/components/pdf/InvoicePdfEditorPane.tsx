'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  ChevronUp,
  Columns,
  Download,
  FileText,
  History,
  Image as ImageIcon,
  Info,
  Italic,
  Palette,
  RotateCcw,
  Settings2,
  Type,
  Undo2,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { getActiveSessionToken } from '@/lib/estimation-new/utils/permissionsApi';
import {
  DEFAULT_INVOICE_PDF_CONFIG,
  INVOICE_PDF_THEMES,
  resolveInvoicePdfTheme,
  type InvoiceElementStyle,
  type InvoicePdfConfig,
} from '@/lib/estimation-new/shared/invoicePdfSettings';
import type { Customer, Estimation } from '@/lib/estimation-new/types/estimation';
import { buildPdfDocumentModel } from '@/lib/estimation-new/utils/pdfDocumentModel';

const SAMPLE_INVOICE_ESTIMATION = {
  id: 'sample-invoice-preview',
  number: 'EST-00000042',
  orderNumber: 'FAC-2027-0001',
  mode: 'location',
  channel: 'configurateur',
  status: 'traite',
  createdAt: '2027-01-01T10:00:00.000Z',
  updatedAt: '2027-01-01T10:30:00.000Z',
  currentVersion: 1,
  client: {
    name: 'Mohamed Moulebhar',
    company: 'Pixia Partner Events',
    email: 'client@exemple.fr',
    phone: '06 12 34 56 78',
    address: '46 cite 68 logts ENRIO, 59000 Lille',
    billingAddress: '46 cite 68 logts ENRIO, 59000 Lille',
    sameBillingAsShipping: true,
    emailVerified: true,
  },
  products: [
    {
      id: 'line-1',
      reference: 'CrcQpSIBgrCBOtRxF7p4',
      name: 'PIXIA RENTAL WRAP P1.953 - Incurvé',
      category: 'dalle',
      specs: '',
      quantity: 1,
      widthMm: 6000,
      heightMm: 5000,
      screenShape: 'plat',
      environment: 'interieur',
      purchasePriceHT: 0,
      salePriceHT: 77880,
      discountPercent: 0,
    },
  ],
  globalDiscountType: 'percent',
  globalDiscountValue: 0,
  shippingFeeHT: 0,
  installationFeeHT: 0,
  taxMode: 'TTC',
  vatRate: 0.2,
  clientNotes: '',
  internalNotes: '',
  supplierNotes: '',
  attachment: null,
  rentalPeriod: {
    startDate: '2027-01-07',
    startTime: '08:00',
    endDate: '2027-01-17',
    endTime: '18:00',
    eventLocation: '46 cite 68 logts ENRIO, 59000 Lille',
  },
  paymentConfig: {
    planType: 'integral',
    depositMode: 'percent',
    depositValue: 30,
    balanceDue: 'avant_expedition',
  },
  payments: [
    {
      id: 'tx-1',
      kind: 'paiement',
      method: 'virement',
      amountTTC: 93456,
      createdAt: '2027-01-01T10:25:00.000Z',
      providerRef: 'VIR-2027-0042',
      webhookEventId: 'sample-tx-1',
    },
  ],
  paymentRequests: [],
  invoices: [
    {
      id: 'inv-1',
      number: 'FAC-2027-0001',
      type: 'solde',
      label: 'Facture définitive',
      estimateVersion: 1,
      amountHT: 77880,
      vatAmount: 15576,
      amountTTC: 93456,
      status: 'payee',
      issuedAt: '2027-01-01T10:25:00.000Z',
      paidAt: '2027-01-01T10:25:00.000Z',
    },
  ],
  history: [],
  versions: [],
  messages: [],
  shipments: [],
} as unknown as Estimation;

const SAMPLE_CUSTOMER: Customer = {
  id: 'sample-cust',
  name: 'Mohamed',
  company: 'Moulebhar',
  email: 'client@exemple.fr',
  phone: '06 12 34 56 78',
  billingAddress: '46 cite 68 logts ENRIO, 59000 Lille',
  shippingAddress: '46 cite 68 logts ENRIO, 59000 Lille',
  emailVerified: true,
  accessStatus: 'active',
  provisionalToken: '',
  createdAt: '2027-01-01T10:00:00.000Z',
  updatedAt: '2027-01-01T10:00:00.000Z',
};

function EditableField({
  id,
  value,
  onChange,
  selectedId,
  setSelectedId,
  elementStyle,
  className = '',
  style = {},
  multiline = false,
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  elementStyle?: InvoiceElementStyle;
  className?: string;
  style?: React.CSSProperties;
  multiline?: boolean;
}) {
  const isSelected = selectedId === id;
  const mergedStyle: React.CSSProperties = {
    ...style,
    ...(elementStyle?.fontSize ? { fontSize: `${elementStyle.fontSize}px` } : {}),
    ...(elementStyle?.color ? { color: elementStyle.color } : {}),
    ...(elementStyle?.fontWeight ? { fontWeight: elementStyle.fontWeight } : {}),
    ...(elementStyle?.fontStyle ? { fontStyle: elementStyle.fontStyle } : {}),
    ...(elementStyle?.textTransform ? { textTransform: elementStyle.textTransform } : {}),
    ...(elementStyle?.textAlign ? { textAlign: elementStyle.textAlign } : {}),
  };

  return (
    <span
      contentEditable
      suppressContentEditableWarning
      onClick={(e) => {
        e.stopPropagation();
        setSelectedId(id);
      }}
      onBlur={(e) => {
        const next = e.currentTarget.textContent ?? '';
        if (next !== value) onChange(next);
      }}
      className={`inline-block min-w-[24px] cursor-text rounded px-0.5 outline-none transition-all ${
        isSelected
          ? 'ring-2 ring-indigo-500 bg-indigo-50/40'
          : 'hover:ring-1 hover:ring-indigo-300/70'
      } ${multiline ? 'w-full whitespace-pre-wrap' : ''} ${className}`}
      style={mergedStyle}
    >
      {value}
    </span>
  );
}

export function InvoicePdfEditorPane({
  onDirtyChange,
}: {
  onDirtyChange?: (dirty: boolean) => void;
} = {}) {
  const [config, setConfig] = useState<InvoicePdfConfig>(DEFAULT_INVOICE_PDF_CONFIG);
  const [savedConfig, setSavedConfig] = useState<InvoicePdfConfig>(DEFAULT_INVOICE_PDF_CONFIG);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showThemes, setShowThemes] = useState(false);
  const [saving, setSaving] = useState(false);
  const histRef = useRef<{ stack: InvoicePdfConfig[]; cursor: number }>({
    stack: [DEFAULT_INVOICE_PDF_CONFIG],
    cursor: 0,
  });
  const [canUndo, setCanUndo] = useState(false);

  const isDirty = useMemo(
    () => JSON.stringify(config) !== JSON.stringify(savedConfig),
    [config, savedConfig]
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    let cancelled = false;
    const token = getActiveSessionToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    void fetch('/api/estimation-new/invoice-pdf-config', {
      method: 'GET',
      headers,
      cache: 'no-store',
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.config) return;
        setConfig(data.config);
        setSavedConfig(data.config);
        histRef.current = { stack: [data.config], cursor: 0 };
        setCanUndo(false);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const commitConfig = (updater: (prev: InvoicePdfConfig) => InvoicePdfConfig) => {
    setConfig((prev) => {
      const next = updater(prev);
      const { stack, cursor } = histRef.current;
      const sliced = stack.slice(0, cursor + 1);
      const nextStack = [...sliced, next].slice(-30);
      histRef.current = { stack: nextStack, cursor: nextStack.length - 1 };
      setCanUndo(histRef.current.cursor > 0);
      return next;
    });
  };

  const undo = () => {
    const { stack, cursor } = histRef.current;
    if (cursor <= 0) return;
    const prev = stack[cursor - 1];
    histRef.current.cursor = cursor - 1;
    setConfig(prev);
    setCanUndo(histRef.current.cursor > 0);
  };

  const previewModel = useMemo(
    () =>
      buildPdfDocumentModel({
        estimation: SAMPLE_INVOICE_ESTIMATION,
        customer: SAMPLE_CUSTOMER,
        role: 'admin',
        invoicePdfConfig: config,
      }),
    [config]
  );

  const theme = resolveInvoicePdfTheme(config.themeId);
  const elStyles = config.elementStyles || {};
  const activeStyle = selectedId && selectedId !== 'logo' && selectedId !== 'bg' ? elStyles[selectedId] || {} : {};

  const updateSelectedStyle = (patch: Partial<InvoiceElementStyle>) => {
    if (!selectedId || selectedId === 'logo' || selectedId === 'bg') return;
    commitConfig((prev) => ({
      ...prev,
      elementStyles: {
        ...(prev.elementStyles || {}),
        [selectedId]: { ...(prev.elementStyles?.[selectedId] || {}), ...patch },
      },
    }));
  };

  const resetSelectedStyle = () => {
    if (!selectedId) return;
    commitConfig((prev) => {
      const nextStyles = { ...(prev.elementStyles || {}) };
      delete nextStyles[selectedId];
      return { ...prev, elementStyles: nextStyles };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = getActiveSessionToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/estimation-new/invoice-pdf-config', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ config }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        const persisted = data.config || config;
        setConfig(persisted);
        setSavedConfig(persisted);
        toast.success('Modèle de facture enregistré avec succès !');
      } else {
        toast.error(data?.error || 'Erreur lors de la sauvegarde.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async () => {
    const token = getActiveSessionToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch('/api/estimation-new/invoice-pdf-config', {
      method: 'GET',
      headers,
      cache: 'no-store',
      credentials: 'include',
    });
    const data = res.ok ? await res.json().catch(() => null) : null;
    if (data?.config) {
      setConfig(data.config);
      setSavedConfig(data.config);
      histRef.current = { stack: [data.config], cursor: 0 };
      setCanUndo(false);
      toast.success('Version enregistrée restaurée !');
    }
  };

  const handleReset = () => {
    commitConfig(() => DEFAULT_INVOICE_PDF_CONFIG);
    setSelectedId(null);
    toast.info('Modèle réinitialisé par défaut (cliquez sur Sauvegarder pour enregistrer).');
  };

  const compressImageFile = (
    file: File,
    maxDim: number,
    mime: 'image/png' | 'image/jpeg',
    quality = 0.85
  ): Promise<string | null> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        if (!raw) return resolve(null);
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 1) * scale));
          const h = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(raw);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL(mime, quality));
        };
        img.onerror = () => resolve(raw);
        img.src = raw;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = await compressImageFile(file, 360, 'image/png', 0.9);
    if (url) commitConfig((p) => ({ ...p, logoUrl: url }));
  };

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = await compressImageFile(file, 1200, 'image/jpeg', 0.82);
    if (url) commitConfig((p) => ({ ...p, backgroundUrl: url }));
  };

  const lit = new Set(['0-2', '1-1', '2-0']);
  const paletteColors = ['#0f172a', '#d97706', '#4f46e5', '#059669', '#e11d48', '#0284c7', '#64748b', '#ffffff'];
  const bgSwatches = ['#ffffff', '#f8fafc', '#f1f5f9', '#fffbeb', '#f0fdf4', '#f5f3ff'];

  return (
    <div
      className="relative flex flex-col items-center pb-40"
      onClick={() => {
        setSelectedId(null);
        setShowThemes(false);
      }}
    >
      {/* Interactive A4 Invoice Sheet (exact ExecutivePdfSheet layout, every element clickable/editable) */}
      <article
        onClick={(e) => {
          e.stopPropagation();
          setSelectedId('bg');
          setShowThemes(false);
        }}
        className="pdf-preview-paper relative mx-auto flex w-[210mm] min-h-[297mm] flex-col text-slate-900 shadow-[0_30px_90px_rgba(0,0,0,0.3)]"
        style={{
          backgroundColor: config.bgColor || '#ffffff',
          backgroundImage: config.backgroundUrl ? `url(${config.backgroundUrl})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        }}
      >
        {config.showTopAccentBar && (
          <div className="flex h-[5px] w-full shrink-0" style={{ backgroundColor: theme.primaryHex }}>
            <div className="h-full w-[30%]" style={{ backgroundColor: theme.accentHex }} />
          </div>
        )}

        <div className="flex flex-1 flex-col px-[14mm] pb-[8mm] pt-[7.5mm]">
          {/* Header */}
          <header className="flex items-start justify-between gap-6 border-b border-slate-200 pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId('logo');
                  }}
                  title="Modifier le logo"
                  className={`relative shrink-0 rounded-lg transition-all ${
                    selectedId === 'logo' ? 'ring-2 ring-indigo-500 ring-offset-2' : 'hover:opacity-85'
                  }`}
                >
                  {config.logoUrl ? (
                    <img
                      src={config.logoUrl}
                      alt={config.brandName}
                      className="h-10 w-10 rounded-lg object-contain"
                    />
                  ) : (
                    <span
                      className="grid h-10 w-10 grid-cols-3 grid-rows-3 gap-[3px] rounded-lg p-[6px]"
                      style={{ backgroundColor: theme.primaryHex }}
                    >
                      {[0, 1, 2].map((r) =>
                        [0, 1, 2].map((c) => (
                          <span
                            key={`${r}-${c}`}
                            className={`rounded-[1.5px] ${lit.has(`${r}-${c}`) ? '' : 'bg-slate-600'}`}
                            style={lit.has(`${r}-${c}`) ? { backgroundColor: theme.accentHex } : undefined}
                          />
                        ))
                      )}
                    </span>
                  )}
                </button>
                <div>
                  <div className="text-[19px] font-bold leading-tight tracking-tight text-slate-900">
                    <EditableField
                      id="brandName"
                      value={config.brandName}
                      onChange={(v) => commitConfig((p) => ({ ...p, brandName: v }))}
                      selectedId={selectedId}
                      setSelectedId={setSelectedId}
                      elementStyle={elStyles.brandName}
                    />
                  </div>
                  <div className="text-[10.5px] text-slate-500">
                    <EditableField
                      id="brandTagline"
                      value={config.brandTagline}
                      onChange={(v) => commitConfig((p) => ({ ...p, brandTagline: v }))}
                      selectedId={selectedId}
                      setSelectedId={setSelectedId}
                      elementStyle={elStyles.brandTagline}
                    />
                  </div>
                </div>
              </div>
              <p className="mt-3 text-[11px] text-slate-500">{previewModel.issuedAtLabel}</p>
              {previewModel.secondaryRef && (
                <p className="mt-0.5 text-[10.5px] text-slate-500">{previewModel.secondaryRef}</p>
              )}
            </div>

            <div className="shrink-0 text-right">
              <div
                className="text-[9.5px] font-bold uppercase tracking-[0.14em]"
                style={{ color: theme.accentHex }}
              >
                <EditableField
                  id="kicker"
                  value={config.kicker}
                  onChange={(v) => commitConfig((p) => ({ ...p, kicker: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.kicker}
                />
              </div>
              <h1 className="mt-0.5 text-[22px] font-bold leading-tight tracking-tight text-slate-900">
                <EditableField
                  id="title"
                  value={config.title}
                  onChange={(v) => commitConfig((p) => ({ ...p, title: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.title}
                />
              </h1>
              <p className="mt-1 font-mono text-[13px] font-bold text-slate-700">
                {previewModel.reference}
              </p>
              <div className="mt-2 flex justify-end">
                <span className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-emerald-700">
                  {previewModel.statusLabel}
                </span>
              </div>
            </div>
          </header>

          {/* Two-column party cards */}
          <section className="mt-4 grid grid-cols-2 gap-4">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3.5 text-[11px] leading-snug">
              <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                <EditableField
                  id="emitterHeading"
                  value={config.emitterHeading}
                  onChange={(v) => commitConfig((p) => ({ ...p, emitterHeading: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.emitterHeading}
                />
              </p>
              <p className="mt-1.5 text-[13px] font-bold text-slate-900">
                <EditableField
                  id="companyName"
                  value={config.companyName}
                  onChange={(v) => commitConfig((p) => ({ ...p, companyName: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.companyName}
                />
              </p>
              <p className="mt-0.5 text-slate-600">
                <EditableField
                  id="companyTagline"
                  value={config.companyTagline}
                  onChange={(v) => commitConfig((p) => ({ ...p, companyTagline: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.companyTagline}
                />
              </p>
              <p className="mt-1.5 text-slate-700">
                <EditableField
                  id="companyAddress"
                  value={config.companyAddress}
                  onChange={(v) => commitConfig((p) => ({ ...p, companyAddress: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.companyAddress}
                />
              </p>
              <p className="mt-1.5 text-[10.5px] text-slate-500">
                <EditableField
                  id="companyEmail"
                  value={config.companyEmail}
                  onChange={(v) => commitConfig((p) => ({ ...p, companyEmail: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.companyEmail}
                />{' '}
                ·{' '}
                <EditableField
                  id="companyPhone"
                  value={config.companyPhone}
                  onChange={(v) => commitConfig((p) => ({ ...p, companyPhone: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.companyPhone}
                />
              </p>
              <div className="mt-2 space-y-0.5 text-[9.5px] text-slate-500">
                <p>
                  SIRET :{' '}
                  <EditableField
                    id="companySiret"
                    value={config.companySiret}
                    onChange={(v) => commitConfig((p) => ({ ...p, companySiret: v }))}
                    selectedId={selectedId}
                    setSelectedId={setSelectedId}
                    elementStyle={elStyles.companySiret}
                  />
                </p>
                <p>
                  TVA Intra. :{' '}
                  <EditableField
                    id="companyVat"
                    value={config.companyVat}
                    onChange={(v) => commitConfig((p) => ({ ...p, companyVat: v }))}
                    selectedId={selectedId}
                    setSelectedId={setSelectedId}
                    elementStyle={elStyles.companyVat}
                  />
                </p>
                <p>
                  <EditableField
                    id="companyRcs"
                    value={config.companyRcs}
                    onChange={(v) => commitConfig((p) => ({ ...p, companyRcs: v }))}
                    selectedId={selectedId}
                    setSelectedId={setSelectedId}
                    elementStyle={elStyles.companyRcs}
                  />
                </p>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3.5 text-[11px] leading-snug">
              <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                <EditableField
                  id="recipientHeading"
                  value={config.recipientHeading}
                  onChange={(v) => commitConfig((p) => ({ ...p, recipientHeading: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.recipientHeading}
                />
              </p>
              <p className="mt-1.5 text-[13px] font-bold text-slate-900">{previewModel.recipient.name}</p>
              {previewModel.recipient.contactName && (
                <p className="mt-0.5 text-slate-600">{previewModel.recipient.contactName}</p>
              )}
              <div className="mt-1.5 space-y-0.5 text-slate-700">
                {previewModel.recipient.addressLines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
              <p className="mt-1.5 text-[10.5px] text-slate-500">
                {[previewModel.recipient.email, previewModel.recipient.phone].filter(Boolean).join(' · ')}
              </p>
              {previewModel.secondaryAddress && (
                <div className="mt-2.5 border-t border-slate-200 pt-2">
                  <p className="text-[8.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    {previewModel.secondaryAddress.heading}
                  </p>
                  <div className="mt-0.5 space-y-0.5 text-[10.5px] text-slate-700">
                    {previewModel.secondaryAddress.lines.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Context metadata strip */}
          {config.showContextStrip && previewModel.contextFacts.length > 0 && (
            <section className="mt-4 grid grid-flow-col auto-cols-fr divide-x divide-slate-200 rounded-md border border-slate-200 bg-white px-2 py-2">
              {previewModel.contextFacts.slice(0, 6).map((fact, idx) => (
                <div key={idx} className="min-w-0 px-2.5">
                  <p className="text-[8.5px] font-bold uppercase tracking-[0.1em] text-slate-400">
                    {fact.label}
                  </p>
                  <p className="mt-0.5 truncate text-[10.5px] font-semibold text-slate-900">
                    {fact.value}
                  </p>
                </div>
              ))}
            </section>
          )}

          {/* Products table */}
          <section className="mt-4">
            <div className="mb-1.5 flex items-baseline justify-between gap-4">
              <h2 className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-900">
                <EditableField
                  id="productSectionTitle"
                  value={config.productSectionTitle}
                  onChange={(v) => commitConfig((p) => ({ ...p, productSectionTitle: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.productSectionTitle}
                />
              </h2>
              {previewModel.productSummaryMeta && (
                <p className="text-[10px] text-slate-500">{previewModel.productSummaryMeta}</p>
              )}
            </div>
            <table className="w-full border-collapse text-left text-[10.5px]">
              <thead>
                <tr className="bg-slate-900 text-white" style={{ backgroundColor: theme.primaryHex }}>
                  {previewModel.productColumns.map((col) => (
                    <th
                      key={col.key}
                      className={`px-2.5 py-2 font-semibold ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {previewModel.productRows.map((row) => (
                  <tr key={row.id} className="bg-white">
                    <td className="whitespace-nowrap px-2.5 py-2.5 align-top font-mono text-[9.5px] text-slate-500">
                      {row.reference}
                    </td>
                    <td className="px-2.5 py-2.5 align-top">
                      <p className="font-semibold text-slate-900">{row.name}</p>
                      {row.ledSummary && (
                        <p className="mt-0.5 text-[9.5px] font-medium text-slate-600">{row.ledSummary}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-semibold tabular-nums text-slate-900">
                      {row.quantity}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-mono text-[10px] tabular-nums text-slate-700">
                      {row.unitPriceHT}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-top text-[10px] tabular-nums text-slate-500">
                      {row.discount}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right align-top font-mono text-[10.5px] font-bold tabular-nums text-slate-900">
                      {row.totalHT}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Payment Summary & Totals */}
          <section className="mt-4 flex items-start justify-between gap-6">
            <div className="min-w-0 flex-1">
              {config.showPaymentSummary && previewModel.paymentSummaryLines.length > 0 && (
                <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    <EditableField
                      id="paymentSummaryHeading"
                      value={config.paymentSummaryHeading}
                      onChange={(v) => commitConfig((p) => ({ ...p, paymentSummaryHeading: v }))}
                      selectedId={selectedId}
                      setSelectedId={setSelectedId}
                      elementStyle={elStyles.paymentSummaryHeading}
                    />
                  </p>
                  <div className="mt-2 space-y-1.5 text-[11px]">
                    {previewModel.paymentSummaryLines.map((line, i) => (
                      <div key={i} className="flex justify-between gap-4 text-slate-600">
                        <span>{line.label}</span>
                        <span className="font-mono tabular-nums">{line.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="w-[78mm] shrink-0 space-y-2">
              <div className="rounded-md border border-slate-200 bg-white px-4 py-2.5 text-[11px]">
                <div className="space-y-1.5">
                  {previewModel.totals
                    .filter((l) => l.emphasis !== 'grand' && l.emphasis !== 'credit')
                    .map((line, i) => (
                      <div
                        key={i}
                        className={`flex justify-between gap-3 ${
                          line.emphasis === 'subtotal'
                            ? 'border-t border-slate-300 pt-1.5 font-bold text-slate-900'
                            : 'text-slate-600'
                        }`}
                      >
                        <span>{line.label}</span>
                        <span className="font-mono tabular-nums text-slate-900">{line.value}</span>
                      </div>
                    ))}
                </div>
              </div>
              {previewModel.totals
                .filter((l) => l.emphasis === 'grand' || l.emphasis === 'credit')
                .map((finalLine, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-3 rounded-md px-4 py-2.5 text-white"
                    style={{ backgroundColor: theme.primaryHex }}
                  >
                    <span className="text-[11px] font-bold">{finalLine.label}</span>
                    <span className="font-mono text-[14px] font-bold tabular-nums">{finalLine.value}</span>
                  </div>
                ))}
            </div>
          </section>

          {/* Payment History */}
          {config.showPaymentHistory && previewModel.recentTransactions.length > 0 && (
            <section className="mt-4">
              <h3 className="mb-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-500">
                <EditableField
                  id="paymentHistoryHeading"
                  value={config.paymentHistoryHeading}
                  onChange={(v) => commitConfig((p) => ({ ...p, paymentHistoryHeading: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.paymentHistoryHeading}
                />
              </h3>
              <table className="w-full border-collapse text-left text-[10px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <th className="px-2.5 py-1.5 font-semibold">Date</th>
                    <th className="px-2.5 py-1.5 font-semibold">Mode</th>
                    <th className="px-2.5 py-1.5 font-semibold">Opération</th>
                    <th className="px-2.5 py-1.5 font-semibold">Référence</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">Montant TTC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewModel.recentTransactions.map((tx, idx) => (
                    <tr key={idx}>
                      <td className="px-2.5 py-1.5 text-slate-600">{tx.date}</td>
                      <td className="px-2.5 py-1.5 text-slate-600">{tx.method}</td>
                      <td className="px-2.5 py-1.5 text-slate-700">{tx.kind}</td>
                      <td className="px-2.5 py-1.5 font-mono text-[9.5px] text-slate-500">{tx.reference}</td>
                      <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {tx.amountTTC}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {/* Payment Instructions */}
          {config.showPaymentInstructions && (
            <section className="mt-3.5 text-[10px] leading-relaxed text-slate-600">
              <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-900">
                <EditableField
                  id="paymentInstructionsTitle"
                  value={config.paymentInstructionsTitle}
                  onChange={(v) => commitConfig((p) => ({ ...p, paymentInstructionsTitle: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.paymentInstructionsTitle}
                />
              </p>
              <div className="mt-1">
                <EditableField
                  id="paymentInstructionsBody"
                  value={config.paymentInstructionsBody}
                  onChange={(v) => commitConfig((p) => ({ ...p, paymentInstructionsBody: v }))}
                  selectedId={selectedId}
                  setSelectedId={setSelectedId}
                  elementStyle={elStyles.paymentInstructionsBody}
                  multiline
                />
              </div>
            </section>
          )}

          {/* Legal Footer */}
          {config.showLegalNotice && (
            <section className="mt-auto border-t border-slate-200 pt-3 text-[8.5px] leading-relaxed text-slate-500">
              <EditableField
                id="legalFooterText"
                value={config.legalFooterText}
                onChange={(v) => commitConfig((p) => ({ ...p, legalFooterText: v }))}
                selectedId={selectedId}
                setSelectedId={setSelectedId}
                elementStyle={elStyles.legalFooterText}
                multiline
              />
            </section>
          )}

          {/* Document footer */}
          <footer className="mt-3 flex items-end justify-between border-t border-slate-200 pt-2.5 text-[8.5px] text-slate-500">
            <div>
              <p>
                {config.companyName} · {config.companyAddress} · {config.companySiret}
              </p>
              <p className="mt-0.5">
                {config.companyEmail} · {config.companyPhone}
              </p>
            </div>
            <p className="font-semibold text-slate-700">Page 1 / 1</p>
          </footer>
        </div>
      </article>

      {/* Contextual SmartToolbar (for any clicked text) */}
      {selectedId && selectedId !== 'logo' && selectedId !== 'bg' && (
        <div
          className="no-print fixed bottom-24 left-1/2 z-[310] flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-gray-200 bg-white p-2 text-slate-900 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1 rounded-xl bg-gray-50 p-1">
            <button
              type="button"
              onClick={() => updateSelectedStyle({ fontSize: Math.max(7, (activeStyle.fontSize || 12) - 1) })}
              className="rounded-lg p-1.5 text-gray-500 hover:bg-white hover:text-gray-900"
              title="Réduire la taille"
            >
              <ChevronDown size={14} />
            </button>
            <span className="min-w-[24px] text-center text-[11px] font-black text-gray-900">
              {activeStyle.fontSize || 12}
            </span>
            <button
              type="button"
              onClick={() => updateSelectedStyle({ fontSize: Math.min(48, (activeStyle.fontSize || 12) + 1) })}
              className="rounded-lg p-1.5 text-gray-500 hover:bg-white hover:text-gray-900"
              title="Agrandir la taille"
            >
              <ChevronUp size={14} />
            </button>
          </div>

          <div className="flex items-center gap-1">
            {paletteColors.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => updateSelectedStyle({ color: c })}
                className={`h-5 w-5 rounded-full border transition-transform ${
                  activeStyle.color === c ? 'scale-125 border-indigo-600' : 'border-gray-200 hover:scale-110'
                }`}
                style={{ backgroundColor: c }}
                title={`Couleur ${c}`}
              />
            ))}
          </div>

          <div className="h-5 w-px bg-gray-200" />

          <button
            type="button"
            onClick={() =>
              updateSelectedStyle({ fontWeight: activeStyle.fontWeight === 700 ? 400 : 700 })
            }
            className={`rounded-lg p-1.5 ${activeStyle.fontWeight === 700 ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-100'}`}
            title="Gras"
          >
            <Bold size={14} />
          </button>
          <button
            type="button"
            onClick={() =>
              updateSelectedStyle({ fontStyle: activeStyle.fontStyle === 'italic' ? 'normal' : 'italic' })
            }
            className={`rounded-lg p-1.5 ${activeStyle.fontStyle === 'italic' ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-100'}`}
            title="Italique"
          >
            <Italic size={14} />
          </button>
          <button
            type="button"
            onClick={() =>
              updateSelectedStyle({
                textTransform: activeStyle.textTransform === 'uppercase' ? 'none' : 'uppercase',
              })
            }
            className={`rounded-lg p-1.5 ${activeStyle.textTransform === 'uppercase' ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-100'}`}
            title="Majuscules"
          >
            <Type size={14} />
          </button>

          <div className="h-5 w-px bg-gray-200" />

          {(['left', 'center', 'right'] as const).map((align) => {
            const Icon = align === 'left' ? AlignLeft : align === 'center' ? AlignCenter : AlignRight;
            return (
              <button
                key={align}
                type="button"
                onClick={() => updateSelectedStyle({ textAlign: align })}
                className={`rounded-lg p-1.5 ${activeStyle.textAlign === align ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-100'}`}
                title={`Aligner (${align})`}
              >
                <Icon size={14} />
              </button>
            );
          })}

          <button
            type="button"
            onClick={resetSelectedStyle}
            className="ml-1 rounded-lg px-2 py-1 text-[10px] font-bold uppercase text-indigo-600 hover:bg-indigo-50"
          >
            Réinit.
          </button>
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="rounded-lg p-1 text-gray-400 hover:text-gray-700"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Logo Toolbar */}
      {selectedId === 'logo' && (
        <div
          className="no-print fixed bottom-24 left-1/2 z-[310] flex -translate-x-1/2 items-center gap-3 rounded-full border border-gray-200 bg-white px-5 py-2.5 text-slate-900 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/40 px-3 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50">
            <ImageIcon size={15} />
            <span>Téléverser Logo</span>
            <input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} />
          </label>
          {config.logoUrl && (
            <button
              type="button"
              onClick={() => commitConfig((p) => ({ ...p, logoUrl: null }))}
              className="text-xs font-bold text-red-500 hover:text-red-700"
            >
              Supprimer
            </button>
          )}
          <button type="button" onClick={() => setSelectedId(null)} className="p-1 text-gray-400 hover:text-gray-700">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Background Toolbar */}
      {selectedId === 'bg' && (
        <div
          className="no-print fixed bottom-24 left-1/2 z-[310] flex -translate-x-1/2 items-center gap-3 rounded-full border border-gray-200 bg-white px-5 py-2.5 text-slate-900 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5">
            {bgSwatches.map((bg) => (
              <button
                key={bg}
                type="button"
                onClick={() => commitConfig((p) => ({ ...p, bgColor: bg }))}
                className={`h-6 w-6 rounded-full border ${
                  config.bgColor === bg ? 'scale-110 border-indigo-600' : 'border-gray-200'
                }`}
                style={{ backgroundColor: bg }}
                title={`Fond ${bg}`}
              />
            ))}
          </div>
          <div className="h-5 w-px bg-gray-200" />
          <label className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-gray-50 px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100">
            <ImageIcon size={14} />
            <span>Image de fond</span>
            <input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={handleBgUpload} />
          </label>
          {config.backgroundUrl && (
            <button
              type="button"
              onClick={() => commitConfig((p) => ({ ...p, backgroundUrl: null }))}
              className="text-xs font-bold text-red-500 hover:text-red-700"
            >
              Retirer
            </button>
          )}
          <button type="button" onClick={() => setSelectedId(null)} className="p-1 text-gray-400 hover:text-gray-700">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Main Bottom Floating Toolbar */}
      <div
        className="no-print fixed bottom-6 left-1/2 z-[300] flex -translate-x-1/2 items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-1.5 rounded-3xl border border-gray-100 bg-white p-1.5 shadow-2xl backdrop-blur-xl">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowThemes((v) => !v)}
              className={`flex items-center gap-2 rounded-2xl p-2.5 transition-all ${
                showThemes ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:bg-gray-50'
              }`}
              title="Thèmes"
            >
              <Palette size={18} />
              <span className="text-[10px] font-bold uppercase tracking-wider md:text-xs">Thèmes</span>
            </button>

            {showThemes && (
              <div className="absolute bottom-full left-0 mb-3 grid min-w-[230px] grid-cols-6 gap-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-2xl">
                <div className="col-span-6 mb-1 px-1 text-[10px] font-bold uppercase tracking-widest text-gray-400">
                  Choisir un thème
                </div>
                {INVOICE_PDF_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => {
                      commitConfig((p) => ({ ...p, themeId: th.id }));
                      setShowThemes(false);
                    }}
                    className={`h-8 w-8 rounded-full border-2 transition-all ${
                      config.themeId === th.id
                        ? 'scale-110 border-indigo-600 ring-2 ring-indigo-100 shadow-lg'
                        : 'border-gray-100 hover:scale-105'
                    }`}
                    style={{ background: th.gradient }}
                    title={th.label}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="mx-1 h-5 w-px bg-gray-100" />

          <div className="flex items-center rounded-2xl bg-gray-50/80 p-1">
            <button
              type="button"
              onClick={() => commitConfig((p) => ({ ...p, showTopAccentBar: !p.showTopAccentBar }))}
              className={`flex items-center gap-1.5 rounded-xl p-2 transition-all ${
                config.showTopAccentBar ? 'bg-white text-slate-700 shadow-sm' : 'text-gray-400 hover:text-gray-600'
              }`}
              title="Barre supérieure"
            >
              <Columns size={15} />
              <span className="text-[10px] font-bold uppercase">Barre</span>
            </button>
            <button
              type="button"
              onClick={() => commitConfig((p) => ({ ...p, showContextStrip: !p.showContextStrip }))}
              className={`flex items-center gap-1.5 rounded-xl p-2 transition-all ${
                config.showContextStrip ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'
              }`}
              title="Bandeau dossier"
            >
              <Settings2 size={15} />
              <span className="text-[10px] font-bold uppercase">Infos</span>
            </button>
            <button
              type="button"
              onClick={() => commitConfig((p) => ({ ...p, showPaymentSummary: !p.showPaymentSummary }))}
              className={`flex items-center gap-1.5 rounded-xl p-2 transition-all ${
                config.showPaymentSummary ? 'bg-white text-emerald-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'
              }`}
              title="Situation de paiement"
            >
              <Wallet size={15} />
              <span className="text-[10px] font-bold uppercase">Paiem.</span>
            </button>
            <button
              type="button"
              onClick={() => commitConfig((p) => ({ ...p, showPaymentHistory: !p.showPaymentHistory }))}
              className={`flex items-center gap-1.5 rounded-xl p-2 transition-all ${
                config.showPaymentHistory ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'
              }`}
              title="Historique des règlements"
            >
              <History size={15} />
              <span className="text-[10px] font-bold uppercase">Hist.</span>
            </button>
            <button
              type="button"
              onClick={() => commitConfig((p) => ({ ...p, showPaymentInstructions: !p.showPaymentInstructions }))}
              className={`flex items-center gap-1.5 rounded-xl p-2 transition-all ${
                config.showPaymentInstructions ? 'bg-white text-amber-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'
              }`}
              title="Modalités de règlement"
            >
              <Info size={15} />
              <span className="text-[10px] font-bold uppercase">Règlem.</span>
            </button>
            <button
              type="button"
              onClick={() => commitConfig((p) => ({ ...p, showLegalNotice: !p.showLegalNotice }))}
              className={`flex items-center gap-1.5 rounded-xl p-2 transition-all ${
                config.showLegalNotice ? 'bg-white text-slate-700 shadow-sm' : 'text-gray-400 hover:text-gray-600'
              }`}
              title="Mentions légales"
            >
              <FileText size={15} />
              <span className="text-[10px] font-bold uppercase">Mentions</span>
            </button>
          </div>

          <div className="mx-1 h-5 w-px bg-gray-100" />

          <div className="flex items-center gap-1.5">
            {isDirty && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700 border border-amber-200 whitespace-nowrap">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                Non enregistré
              </span>
            )}
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              title="Annuler"
              className={`rounded-xl p-2.5 transition-all ${
                canUndo ? 'text-indigo-600 hover:bg-indigo-50' : 'text-gray-200'
              }`}
            >
              <Undo2 size={18} />
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              title="Enregistrer le modèle de facture"
              className={`inline-flex items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap disabled:opacity-50 ${
                isDirty
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25 hover:bg-emerald-700'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              {saving ? <Check size={15} /> : <Download size={15} />}
              <span>{saving ? 'Enregistrement…' : 'Enregistrer'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRestore()}
              title="Rétablir la version enregistrée"
              className="rounded-xl p-2.5 text-blue-500 transition-all hover:bg-blue-50"
            >
              <RotateCcw size={18} />
            </button>
            <button
              type="button"
              onClick={handleReset}
              title="Réinitialiser par défaut"
              className="rounded-xl p-2.5 text-gray-300 transition-all hover:bg-red-50 hover:text-red-500"
            >
              <RotateCcw size={18} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
