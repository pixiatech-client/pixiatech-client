export interface Forwarder {
  id: string;
  name: string;
  city: string;
  country: string;
  contactName: string;
  email: string;
  phone: string;
  specialties: string;
  avatarUrl?: string;
  preferredLanguage?: 'fr' | 'en' | 'zh';
}

export const FORWARDERS: readonly Forwarder[] = [];

export const FORWARDER_ID_SET: ReadonlySet<string> = new Set();

export function getForwarderById(id?: string | null): Forwarder | undefined {
  if (!id) return undefined;
  return FORWARDERS.find((f) => f.id === id);
}
