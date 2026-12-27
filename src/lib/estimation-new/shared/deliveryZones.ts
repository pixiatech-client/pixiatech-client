/**
 * Default French delivery & installation pricing zones.
 *
 * INTEGRATION PROD :
 * Remplacez ou alimentez cette table à partir de votre grille tarifaire de zones
 * enregistrée côté base de données (frais de livraison et d’installation HT par zone).
 * Les champs Frais de livraison / Frais d’installation restent toujours modifiables
 * manuellement dans l’estimation (ex. geste commercial).
 */
export interface DeliveryZoneTariff {
  id: string;
  label: string;
  shippingFeeHT: number;
  installationFeeHT: number;
  /** 2-digit French department prefixes (e.g. '75', '92') or '20'/'2A'/'2B'. */
  deptPrefixes: string[];
  /** Optional lowercase city keywords matched when postal code is omitted. */
  keywords: string[];
}

export const DELIVERY_ZONES: readonly DeliveryZoneTariff[] = [
  {
    id: 'idf',
    label: 'Île-de-France',
    shippingFeeHT: 180,
    installationFeeHT: 450,
    deptPrefixes: ['75', '77', '78', '91', '92', '93', '94', '95'],
    keywords: ['paris', 'boulogne', 'nanterre', 'pantin', 'versailles', 'créteil', 'saint-denis'],
  },
  {
    id: 'auvergne_ra',
    label: 'Lyon & Auvergne-Rhône-Alpes',
    shippingFeeHT: 290,
    installationFeeHT: 650,
    deptPrefixes: ['01', '03', '07', '15', '26', '38', '42', '43', '63', '69', '73', '74'],
    keywords: ['lyon', 'grenoble', 'annecy', 'saint-étienne', 'clermont-ferrand', 'villeurbanne'],
  },
  {
    id: 'paca',
    label: 'Provence-Alpes-Côte d’Azur',
    shippingFeeHT: 340,
    installationFeeHT: 720,
    deptPrefixes: ['04', '05', '06', '13', '83', '84'],
    keywords: ['marseille', 'nice', 'cannes', 'toulon', 'avignon', 'aix-en-provence', 'monaco'],
  },
  {
    id: 'nouvelle_aquitaine',
    label: 'Bordeaux & Nouvelle-Aquitaine',
    shippingFeeHT: 320,
    installationFeeHT: 680,
    deptPrefixes: ['16', '17', '19', '23', '24', '33', '40', '47', '64', '79', '86', '87'],
    keywords: ['bordeaux', 'la rochelle', 'pau', 'biarritz', 'poitiers', 'limoges'],
  },
  {
    id: 'hauts_de_france',
    label: 'Lille & Hauts-de-France',
    shippingFeeHT: 260,
    installationFeeHT: 590,
    deptPrefixes: ['02', '59', '60', '62', '80'],
    keywords: ['lille', 'amiens', 'dunkerque', 'calais', 'roubaix', 'tourcoing'],
  },
  {
    id: 'grand_est',
    label: 'Strasbourg & Grand Est',
    shippingFeeHT: 290,
    installationFeeHT: 640,
    deptPrefixes: ['08', '10', '51', '52', '54', '55', '57', '67', '68', '88'],
    keywords: ['strasbourg', 'metz', 'nancy', 'reims', 'mulhouse', 'colmar'],
  },
  {
    id: 'occitanie',
    label: 'Toulouse / Montpellier & Occitanie',
    shippingFeeHT: 330,
    installationFeeHT: 690,
    deptPrefixes: ['09', '11', '12', '30', '31', '32', '34', '46', '48', '65', '66', '81', '82'],
    keywords: ['toulouse', 'montpellier', 'nîmes', 'perpignan', 'béziers', 'carcassonne'],
  },
  {
    id: 'corse_dom',
    label: 'Corse & Outre-mer',
    shippingFeeHT: 650,
    installationFeeHT: 980,
    deptPrefixes: ['20', '2A', '2B', '97'],
    keywords: ['ajaccio', 'bastia', 'corse', 'réunion', 'martinique', 'guadeloupe'],
  },
  {
    id: 'france_metro',
    label: 'France métropolitaine (zone standard)',
    shippingFeeHT: 310,
    installationFeeHT: 650,
    deptPrefixes: [],
    keywords: ['nantes', 'rennes', 'tours', 'dijon', 'beaune', 'orléans', 'caen', 'rouen', 'angers'],
  },
] as const;

export function matchDeliveryZone(address: string | undefined | null): DeliveryZoneTariff | null {
  const clean = (address || '').trim();
  if (clean.length < 3) return null;

  // 1) Try matching a 5-digit French postal code (e.g. 75008, 69008, 06000)
  const postalMatch = clean.match(/\b(\d{5})\b/);
  if (postalMatch) {
    const prefix = postalMatch[1].slice(0, 2);
    for (const zone of DELIVERY_ZONES) {
      if (zone.deptPrefixes.includes(prefix)) {
        return zone;
      }
    }
    return DELIVERY_ZONES.find((z) => z.id === 'france_metro') ?? null;
  }

  // 2) Fallback: match city keyword (case-insensitive)
  const lower = clean.toLowerCase();
  for (const zone of DELIVERY_ZONES) {
    if (zone.keywords.some((kw) => lower.includes(kw))) {
      return zone;
    }
  }

  return null;
}
