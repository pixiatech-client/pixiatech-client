export type ClientPortalSection =
  | 'dashboard'
  | 'commandes'
  | 'mes_commandes'
  | 'estimations'
  | 'documents'
  | 'litiges'
  | 'parametres';

export type ClientLocale = 'fr' | 'en' | 'zh';

export type DisputeStatus = 'ouvert' | 'en_cours' | 'resolu';

export interface ClientDispute {
  id: string;
  reference: string;
  estimationId?: string;
  orderRef: string;
  category: 'livraison' | 'produit' | 'facturation' | 'autre';
  subject: string;
  description: string;
  status: DisputeStatus;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface ClientInvoiceRequest {
  id: string;
  orderRef: string;
  note: string;
  createdAt: string; // ISO
  status: 'envoyee' | 'traitee';
}

export const DISPUTE_CATEGORY_LABELS: Record<ClientDispute['category'], string> = {
  livraison: 'Livraison / Colis',
  produit: 'Matériel LED / Conformité',
  facturation: 'Facturation / TVA',
  autre: 'Autre demande',
};

export const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  ouvert: 'Ouvert',
  en_cours: 'En traitement',
  resolu: 'Résolu',
};

export function loadCustomerDisputes(customerId: string): ClientDispute[] {
  try {
    const raw = window.localStorage.getItem(`pixiatech-client-disputes:${customerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ClientDispute[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomerDisputes(customerId: string, items: ClientDispute[]): void {
  try {
    window.localStorage.setItem(`pixiatech-client-disputes:${customerId}`, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCustomerInvoiceRequests(customerId: string): ClientInvoiceRequest[] {
  try {
    const raw = window.localStorage.getItem(`pixiatech-client-invoice-reqs:${customerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ClientInvoiceRequest[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomerInvoiceRequests(
  customerId: string,
  items: ClientInvoiceRequest[],
): void {
  try {
    window.localStorage.setItem(
      `pixiatech-client-invoice-reqs:${customerId}`,
      JSON.stringify(items),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function formatTimeGreeting(locale: ClientLocale, now = new Date()): string {
  const hour = now.getHours();
  if (locale === 'zh') {
    if (hour < 12) return '早上好';
    if (hour < 18) return '下午好';
    return '晚上好';
  }
  if (locale === 'en') {
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }
  if (hour < 12) return 'Bonjour';
  if (hour < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

export function getFirstName(fullName: string, company: string): string {
  const cleaned = (fullName || '').trim();
  if (cleaned) return cleaned.split(/\s+/)[0];
  return (company || 'Client').trim();
}
