import type {
  BackgroundThemeId,
  ModelConfigurationId,
  SpeedPreset,
  SubsystemFocusId,
} from '../types/configurator';

export interface TechnicalSpecItem {
  index: string;
  focusId: Extract<SubsystemFocusId, '01' | '02' | '03' | '04'>;
  title: string;
  summary: string;
  rightMetric: string;
  details: string[];
}

export interface ModelConfigurationMeta {
  id: ModelConfigurationId;
  shortLabel: string;
  title: string;
  reference: string;
  dimensionsLabel: string;
  description: string;
}

export interface BackgroundThemeMeta {
  id: BackgroundThemeId;
  slotNumber: 1 | 2 | 3;
  label: string;
  buttonBgHex: string;
  pageWashGradient: string;
  sceneBgHex: string;
  floorGlowHex: number;
  floorGlowOpacity: number;
  fillLightHex: number;
  rimLightHex: number;
}

export const DEFAULT_HOLO_VIDEO_URL = '/product-3d/model8-holocabinet/assets/videos/koi_holo_alpha.webm';

export const PRODUCT_DIMENSIONS_MM = {
  cabinetWidth: 730,
  cabinetHeight: 1796,
  cabinetDepth: 170,
  displayWidth: 620,
  displayHeight: 1490,
  fanDiameter: 615,
  baseWidth: 800,
  baseDepth: 320,
} as const;

/**
 * Scene scale: 1 Three.js unit = 1 meter.
 * Exact manufacturer dimensions converted to meters.
 */
export const SCENE_SCALE = {
  cabinetWidth: 0.73,
  cabinetHeight: 1.796,
  cabinetDepth: 0.17,
  displayWidth: 0.62,
  displayHeight: 1.49,
  fanSize: 0.615,
  fanRadius: 0.3075,
  baseWidth: 0.8,
  baseDepth: 0.32,
  baseHeight: 0.042,
  /** Vertical spacing between the 3 stacked fan centers inside the 1490mm display zone */
  fanVerticalSpacing: 0.44,
  /** Unified grand open multi-fan matrix enclosure */
  matrixWidth: 3.16,
  matrixHeight: 1.72,
  matrixDepth: 0.24,
} as const;

export const PRODUCT_HEADER_META = {
  kicker: '02 / SÉRIE PXT-1×3 · MEUBLE HOLOGRAPHIQUE DYNAMIQUE',
  title: 'Meuble Holographique PXT-1×3',
  manufacturer: 'PIXIATECH',
  reference: 'PXT-1×3',
  serialCode: 'PXT-1×3-HOLO-CABINET',
  subtitle: 'Caisson transparent à trois modules LED rotatifs superposés & matrice multi-ventilateurs',
  specsLine: '730 × 1796 × 170 mm · 216 W · 2166 LED',
} as const;

export const BACKGROUND_THEMES: Record<BackgroundThemeId, BackgroundThemeMeta> = {
  'amber-night': {
    id: 'amber-night',
    slotNumber: 1,
    label: 'Fond 1 : Nuit ambrée',
    buttonBgHex: '#FF9900',
    pageWashGradient:
      'radial-gradient(62% 58% at 10% 10%, rgba(16, 52, 84, 0.36) 0%, rgba(5, 6, 7, 0) 70%), radial-gradient(56% 62% at 92% 45%, rgba(176, 98, 10, 0.25) 0%, rgba(5, 6, 7, 0) 72%)',
    sceneBgHex: '#050608',
    floorGlowHex: 0x453014,
    floorGlowOpacity: 0.30,
    fillLightHex: 0x93c5fd,
    rimLightHex: 0xffb85c,
  },
  'ice-prism': {
    id: 'ice-prism',
    slotNumber: 2,
    label: 'Fond 2 : Glace prisme',
    buttonBgHex: '#38BDF8',
    pageWashGradient:
      'radial-gradient(62% 58% at 10% 10%, rgba(16, 94, 128, 0.38) 0%, rgba(5, 6, 7, 0) 72%), radial-gradient(56% 62% at 92% 48%, rgba(44, 34, 110, 0.30) 0%, rgba(5, 6, 7, 0) 72%)',
    sceneBgHex: '#05080d',
    floorGlowHex: 0x304a60,
    floorGlowOpacity: 0.36,
    fillLightHex: 0xbae6fd,
    rimLightHex: 0x818cf8,
  },
  'boreal-emerald': {
    id: 'boreal-emerald',
    slotNumber: 3,
    label: 'Fond 3 : Émeraude boréale',
    buttonBgHex: '#2DD4BF',
    pageWashGradient:
      'radial-gradient(62% 58% at 10% 10%, rgba(12, 88, 78, 0.40) 0%, rgba(5, 6, 7, 0) 72%), radial-gradient(56% 62% at 92% 48%, rgba(46, 26, 92, 0.26) 0%, rgba(5, 6, 7, 0) 72%)',
    sceneBgHex: '#050908',
    floorGlowHex: 0x1d4b3f,
    floorGlowOpacity: 0.36,
    fillLightHex: 0x99f6e4,
    rimLightHex: 0x34d399,
  },
};

export const MODEL_CONFIGURATIONS: Record<ModelConfigurationId, ModelConfigurationMeta> = {
  'sn-1x3': {
    id: 'sn-1x3',
    shortLabel: 'PXT-1×3',
    title: 'Caisson complet PXT-1×3',
    reference: 'PXT-1×3 · FENÊTRES TRANSPARENTES',
    dimensionsLabel: '730 × 1796 × 170 mm · 3 modules · 216 W',
    description: 'Trois modules holographiques 615 × 615 mm superposés dans le caisson transparent sur socle.',
  },
  'single-module': {
    id: 'single-module',
    shortLabel: 'Module 615',
    title: 'Module individuel 615 × 615 mm',
    reference: 'UNITÉ ROTATIVE · VUE RAPPROCHÉE',
    dimensionsLabel: '615 × 615 mm · Moteur central & bras LED',
    description: 'Inspection détaillée d’un ventilateur holographique unitaire, moyeu moteur et pales LED.',
  },
  'multi-splicing': {
    id: 'multi-splicing',
    shortLabel: 'Grand Box',
    title: 'Grand Caisson Matrice Multi-Ventilateurs',
    reference: 'CAISSON OUVERT MULTI-VENTILATEURS · 6×3',
    dimensionsLabel: 'Grand caisson unifié · 18 rotors synchronisés · Fenêtre transparente',
    description: 'Grand caisson unique à cadre ouvert et grille de ventilateurs holographiques synchronisés.',
  },
};

export const TECHNICAL_SPEC_ITEMS: TechnicalSpecItem[] = [
  {
    index: '01.',
    focusId: '01',
    title: 'Structure caisson transparent & socle',
    summary: 'Caisson 730 × 1796 × 170 mm · Vitres avant/arrière · Socle ~800 × 320 mm',
    rightMetric: '730 × 1796 mm',
    details: [
      'Enveloppe extérieure 730 × 1796 × 170 mm à fenêtres transparentes avant et arrière',
      'Socle stabilisateur inférieur ~800 × 320 mm avec platines et patins usinés',
      'Architecture rigide laissant voir à travers la chambre optique et les rotors',
    ],
  },
  {
    index: '02.',
    focusId: '02',
    title: 'Modules holographiques superposés',
    summary: '3 ventilateurs 615 × 615 mm · Surface assemblée 620 × 1490 mm',
    rightMetric: '2166 LED',
    details: [
      'Module unitaire 615 × 615 mm : moteur central, stator cuivre et 4 bras LED',
      'Surface d’affichage assemblée 620 × 1490 mm par alignement des 3 rotors',
      'En mode Grand Box : matrice continue de 18 rotors synchronisés dans un caisson unique',
    ],
  },
  {
    index: '03.',
    focusId: '03',
    title: 'Alimentation & réglages optiques',
    summary: 'Puissance nominale 216 W · Entrée AC 100–240 V · Réglage angle/lum.',
    rightMetric: '216 W',
    details: [
      'Puissance nominale 216 W avec alimentation secteur universelle AC 100–240 V',
      'Réglage de luminosité, d’intensité et d’angle de projection devant la façade',
      'Projection frontale en avant-plan avec persistance rétinienne haute définition',
    ],
  },
  {
    index: '04.',
    focusId: '04',
    title: 'Connectivité & synchronisation PXT-SYNC',
    summary: 'Bluetooth · Télécommande · Assemblage multiplateforme',
    rightMetric: 'Sync / BT',
    details: [
      'Pilotage à distance par télécommande et module Bluetooth intégré PXT-SYNC',
      'Synchronisation précise des phases entre les rotors et matrices multi-ventilateurs',
      'Compatible avec l’assemblage multiplateforme dans un caisson ouvert unifié',
    ],
  },
];

export const SPEED_PRESET_CONFIG: Record<
  SpeedPreset,
  { label: string; targetNormalized: number; maxRadPerSec: number; approxRpm: number }
> = {
  slow: { label: 'Lent', targetNormalized: 0.42, maxRadPerSec: 18, approxRpm: 380 },
  medium: { label: 'Moyen', targetNormalized: 0.68, maxRadPerSec: 32, approxRpm: 620 },
  fast: { label: 'Rapide', targetNormalized: 0.86, maxRadPerSec: 46, approxRpm: 820 },
  max: { label: 'Max', targetNormalized: 1.0, maxRadPerSec: 60, approxRpm: 960 },
};
