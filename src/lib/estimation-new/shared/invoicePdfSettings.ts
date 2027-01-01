export type InvoicePdfThemeId = 'amber' | 'indigo' | 'emerald' | 'rose' | 'cyan' | 'slate';

export interface InvoicePdfTheme {
  id: InvoicePdfThemeId;
  label: string;
  accentHex: string;
  primaryHex: string;
  accentRgb: [number, number, number];
  primaryRgb: [number, number, number];
  gradient: string;
}

export const INVOICE_PDF_THEMES: InvoicePdfTheme[] = [
  {
    id: 'amber',
    label: 'Ambre & Obsidienne',
    accentHex: '#d97706',
    primaryHex: '#0f172a',
    accentRgb: [217, 119, 6],
    primaryRgb: [15, 23, 42],
    gradient: 'linear-gradient(135deg, #0f172a 0%, #d97706 100%)',
  },
  {
    id: 'indigo',
    label: 'Indigo & Ardoise',
    accentHex: '#4f46e5',
    primaryHex: '#1e1b4b',
    accentRgb: [79, 70, 229],
    primaryRgb: [30, 27, 75],
    gradient: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 100%)',
  },
  {
    id: 'emerald',
    label: 'Émeraude & Carbone',
    accentHex: '#059669',
    primaryHex: '#064e3b',
    accentRgb: [5, 150, 105],
    primaryRgb: [6, 78, 59],
    gradient: 'linear-gradient(135deg, #064e3b 0%, #059669 100%)',
  },
  {
    id: 'rose',
    label: 'Rubis & Anthracite',
    accentHex: '#e11d48',
    primaryHex: '#1e293b',
    accentRgb: [225, 29, 72],
    primaryRgb: [30, 41, 59],
    gradient: 'linear-gradient(135deg, #1e293b 0%, #e11d48 100%)',
  },
  {
    id: 'cyan',
    label: 'Cyan & Marine',
    accentHex: '#0284c7',
    primaryHex: '#0c4a6e',
    accentRgb: [2, 132, 199],
    primaryRgb: [12, 74, 110],
    gradient: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 100%)',
  },
  {
    id: 'slate',
    label: 'Monochrome Ardoise',
    accentHex: '#475569',
    primaryHex: '#0f172a',
    accentRgb: [71, 85, 105],
    primaryRgb: [15, 23, 42],
    gradient: 'linear-gradient(135deg, #0f172a 0%, #475569 100%)',
  },
];

export interface InvoiceElementStyle {
  fontSize?: number;
  color?: string;
  fontWeight?: number | string;
  fontStyle?: 'normal' | 'italic';
  textTransform?: 'none' | 'uppercase';
  textAlign?: 'left' | 'center' | 'right';
}

export interface InvoicePdfConfig {
  themeId: InvoicePdfThemeId;
  bgColor: string;
  backgroundUrl?: string | null;
  logoUrl?: string | null;
  brandName: string;
  brandTagline: string;
  kicker: string;
  title: string;
  emitterHeading: string;
  companyName: string;
  companyTagline: string;
  companyAddress: string;
  companyEmail: string;
  companyPhone: string;
  companySiret: string;
  companyVat: string;
  companyRcs: string;
  recipientHeading: string;
  productSectionTitle: string;
  paymentSummaryHeading: string;
  paymentHistoryHeading: string;
  paymentInstructionsTitle: string;
  paymentInstructionsBody: string;
  legalFooterText: string;
  showTopAccentBar: boolean;
  showContextStrip: boolean;
  showPaymentSummary: boolean;
  showPaymentHistory: boolean;
  showPaymentInstructions: boolean;
  showLegalNotice: boolean;
  elementStyles?: Record<string, InvoiceElementStyle>;
}

export const DEFAULT_INVOICE_PDF_CONFIG: InvoicePdfConfig = {
  themeId: 'amber',
  bgColor: '#ffffff',
  backgroundUrl: null,
  logoUrl: null,
  brandName: 'PixiaTech',
  brandTagline: 'Écrans LED professionnels & intégration audiovisuelle',
  kicker: 'Facture',
  title: 'Facture',
  emitterHeading: 'Émetteur',
  companyName: 'PixiaTech SAS',
  companyTagline: 'Écrans LED professionnels & intégration audiovisuelle',
  companyAddress: '18 rue Denis Papin, 93500 Pantin',
  companyEmail: 'facturation@pixiatech.fr',
  companyPhone: '+33 1 86 95 42 10',
  companySiret: '894 217 605 00024',
  companyVat: 'FR47894217605',
  companyRcs: 'RCS Bobigny B 894 217 605',
  recipientHeading: 'Client',
  productSectionTitle: 'Détail des prestations & équipements',
  paymentSummaryHeading: 'Situation de paiement',
  paymentHistoryHeading: 'Historique des règlements',
  paymentInstructionsTitle: 'Modalités de règlement',
  paymentInstructionsBody:
    'Virement bancaire SEPA : IBAN FR76 3000 4028 3700 0104 9281 745 · BIC BNPAFRPPXXX. Paiement par carte et lien sécurisé disponibles depuis votre espace client.',
  legalFooterText:
    'Facture conforme à l’article 289 du CGI. Escompte pour paiement anticipé : néant. Tout retard de paiement entraîne des pénalités légales et une indemnité forfaitaire de 40 € (art. L441-10 C. com.).',
  showTopAccentBar: true,
  showContextStrip: true,
  showPaymentSummary: true,
  showPaymentHistory: true,
  showPaymentInstructions: true,
  showLegalNotice: true,
  elementStyles: {},
};

export function resolveInvoicePdfTheme(themeId?: string): InvoicePdfTheme {
  return INVOICE_PDF_THEMES.find((t) => t.id === themeId) || INVOICE_PDF_THEMES[0];
}
