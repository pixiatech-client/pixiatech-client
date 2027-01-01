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

export const FORWARDERS: readonly Forwarder[] = [
  {
    id: 'fwd-bollore',
    name: 'Bolloré Logistics',
    city: 'Roissy-CDG',
    country: 'France',
    contactName: 'Karim Mansouri',
    email: 'ops.cdg@bollore-logistics.example',
    phone: '+33 1 48 62 19 40',
    specialties: 'Fret aérien & import LED',
    preferredLanguage: 'fr',
  },
  {
    id: 'fwd-kuehne',
    name: 'Kuehne+Nagel France',
    city: 'Le Havre',
    country: 'France',
    contactName: 'Olivier Perrin',
    email: 'import.lehavre@kn-france.example',
    phone: '+33 2 35 19 74 20',
    specialties: 'Fret maritime & dédouanement',
    preferredLanguage: 'en',
  },
  {
    id: 'fwd-dhl',
    name: 'DHL Global Forwarding',
    city: 'Marseille',
    country: 'France',
    contactName: 'Sophie Girard',
    email: 'cargo.mrs@dhl-forwarding.example',
    phone: '+33 4 91 09 55 80',
    specialties: 'Transport express & livraison directe',
    preferredLanguage: 'en',
  },
];

export const FORWARDER_ID_SET: ReadonlySet<string> = new Set(FORWARDERS.map((f) => f.id));

export function getForwarderById(id?: string | null): Forwarder | undefined {
  if (!id) return undefined;
  return FORWARDERS.find((f) => f.id === id);
}
