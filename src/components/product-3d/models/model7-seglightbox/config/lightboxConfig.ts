export type LightboxFormatId = '1x2m' | '2x2m' | '1x2.5m' | '2x2.5m';
export type InstallPoseId = 'standing' | 'wall' | 'suspended' | 'ceiling' | 'floor';
export type CameraPresetId = 'threeQuarter' | 'front' | 'profile' | 'back';
export type AmbianceId = 'phase1' | 'phase2' | 'phase3';
export type VisualPresetId = 'perfume' | 'amber_bottle' | 'azur_bottle' | 'fizz_bottle';
export type LayerId = '01' | '02' | '03' | '04';

export interface LightboxFormatSpec {
  id: LightboxFormatId;
  label: string;
  modelCode: string;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  weightKg: number;
  unitCount: 1 | 2;
  ledPanelCount: number;
  ledBarsPerPanel: number;
  ledRowCount: number;
  zoneCount: number;
}

export interface InstallPoseSpec {
  id: InstallPoseId;
  label: string;
  shortLabel: string;
  specBadge: string;
  modelPrefix: string;
  isColorOnlySurface: boolean;
  description: string;
}

export interface VisualPresetSpec {
  id: VisualPresetId;
  label: string;
  lightLabel: string;
  programIndex: number;
  accentHex: string;
  secondaryHex: string;
}

export interface AmbianceSpec {
  id: AmbianceId;
  number: '1' | '2' | '3';
  label: string;
  swatchColor: string;
  blobA: string;
  blobB: string;
  blobC: string;
  beam: string;
  studioKeyHex: number;
  studioRimHex: number;
}

export interface LayerSpec {
  id: LayerId;
  title: string;
  ceilingTitle?: string;
  floorTitle?: string;
  subtitle: string;
  ceilingSubtitle?: string;
  floorSubtitle?: string;
  rightMetric: (pose: InstallPoseSpec, format: LightboxFormatSpec) => string;
}

export const LIGHTBOX_FORMATS: Record<LightboxFormatId, LightboxFormatSpec> = {
  '1x2m': {
    id: '1x2m',
    label: '1×2m',
    modelCode: 'SN-RGB-K1',
    widthMm: 1000,
    heightMm: 2000,
    depthMm: 80,
    weightKg: 20,
    unitCount: 1,
    ledPanelCount: 5,
    ledBarsPerPanel: 5,
    ledRowCount: 25,
    zoneCount: 4,
  },
  '2x2m': {
    id: '2x2m',
    label: '2×2m',
    modelCode: 'SN-RGB-K1 ×2',
    widthMm: 2000,
    heightMm: 2000,
    depthMm: 80,
    weightKg: 40,
    unitCount: 2,
    ledPanelCount: 5,
    ledBarsPerPanel: 5,
    ledRowCount: 25,
    zoneCount: 8,
  },
  '1x2.5m': {
    id: '1x2.5m',
    label: '1×2.5m',
    modelCode: 'SN-RGB-K2',
    widthMm: 1000,
    heightMm: 2500,
    depthMm: 80,
    weightKg: 23,
    unitCount: 1,
    ledPanelCount: 5,
    ledBarsPerPanel: 5,
    ledRowCount: 25,
    zoneCount: 4,
  },
  '2x2.5m': {
    id: '2x2.5m',
    label: '2×2.5m',
    modelCode: 'SN-RGB-K2 ×2',
    widthMm: 2000,
    heightMm: 2500,
    depthMm: 80,
    weightKg: 46,
    unitCount: 2,
    ledPanelCount: 5,
    ledBarsPerPanel: 5,
    ledRowCount: 25,
    zoneCount: 8,
  },
};

export const INSTALL_POSES: Record<InstallPoseId, InstallPoseSpec> = {
  standing: {
    id: 'standing',
    label: 'SUR PIED',
    shortLabel: 'Sur pied',
    specBadge: 'Sur pied',
    modelPrefix: 'PXT-RGB-K1',
    isColorOnlySurface: false,
    description: 'SUR PIED · Double butée inférieure pivotante 90° · Emprise au sol 420 mm',
  },
  wall: {
    id: 'wall',
    label: 'MURAL',
    shortLabel: 'Mural',
    specBadge: 'Mural',
    modelPrefix: 'PXT-RGB-K1',
    isColorOnlySurface: false,
    description: 'MURAL · Fixations arrière affleurantes · Épaisseur totale 80 mm',
  },
  suspended: {
    id: 'suspended',
    label: 'SUSPENDU',
    shortLabel: 'Suspendu',
    specBadge: 'Suspendu',
    modelPrefix: 'PXT-RGB-K1',
    isColorOnlySurface: false,
    description: 'SUSPENDU · Supports de suspension supérieurs & câbles acier haute charge',
  },
  ceiling: {
    id: 'ceiling',
    label: 'PLAFOND',
    shortLabel: 'Plafonnier',
    specBadge: 'Plafonnier',
    modelPrefix: 'PXT-SKY-RGB',
    isColorOnlySurface: true,
    description: 'PLAFONNIER SKY · Sans visuel · Transformateur 5M-RGB monté au-dessus & 4 câbles',
  },
  floor: {
    id: 'floor',
    label: 'SOL',
    shortLabel: 'Dalle sol',
    specBadge: 'Sol piéton',
    modelPrefix: 'PXT-FLOOR-RGB',
    isColorOnlySurface: true,
    description: 'DALLE AU SOL · Sans tissu ni dessin · Verre trempé antidérapant carrossable',
  },
};

export const VISUAL_PRESETS: VisualPresetSpec[] = [
  {
    id: 'perfume',
    label: 'Parfum · Contour RGB',
    lightLabel: 'Lumière · Onde Ambre Or',
    programIndex: 1,
    accentHex: '#F97316',
    secondaryHex: '#FACC15',
  },
  {
    id: 'amber_bottle',
    label: 'Ombree · Ambre',
    lightLabel: 'Lumière · Flux Cuivre',
    programIndex: 2,
    accentHex: '#B45309',
    secondaryHex: '#F59E0B',
  },
  {
    id: 'azur_bottle',
    label: 'Azur · Ondes',
    lightLabel: 'Lumière · Onde Azur Cyan',
    programIndex: 3,
    accentHex: '#38BDF8',
    secondaryHex: '#0EA5E9',
  },
  {
    id: 'fizz_bottle',
    label: 'Soda · Éclat',
    lightLabel: 'Lumière · Spectre Rubis',
    programIndex: 4,
    accentHex: '#EF4444',
    secondaryHex: '#F97316',
  },
];

export const AMBIANCE_PRESETS: Record<AmbianceId, AmbianceSpec> = {
  phase1: {
    id: 'phase1',
    number: '1',
    label: 'Fond 1 : Nuit ambrée',
    swatchColor: 'rgb(255, 153, 0)',
    blobA: 'rgba(15, 76, 129, 0.28)',
    blobB: 'rgba(255, 153, 0, 0.24)',
    blobC: 'rgba(245, 158, 11, 0.14)',
    beam: 'linear-gradient(90deg, transparent 0%, rgba(255, 153, 0, 0.24) 35%, rgba(15, 76, 129, 0.28) 68%, transparent 100%)',
    studioKeyHex: 0xffe4b8,
    studioRimHex: 0xf59e0b,
  },
  phase2: {
    id: 'phase2',
    number: '2',
    label: 'Fond 2 : Glace prisme',
    swatchColor: 'rgb(56, 189, 248)',
    blobA: 'rgba(56, 189, 248, 0.24)',
    blobB: 'rgba(99, 102, 241, 0.22)',
    blobC: 'rgba(14, 165, 233, 0.14)',
    beam: 'linear-gradient(90deg, transparent 0%, rgba(56, 189, 248, 0.22) 35%, rgba(99, 102, 241, 0.26) 68%, transparent 100%)',
    studioKeyHex: 0xe0f2fe,
    studioRimHex: 0x38bdf8,
  },
  phase3: {
    id: 'phase3',
    number: '3',
    label: 'Fond 3 : Émeraude boréale',
    swatchColor: 'rgb(16, 185, 129)',
    blobA: 'rgba(16, 185, 129, 0.24)',
    blobB: 'rgba(6, 182, 212, 0.22)',
    blobC: 'rgba(139, 92, 246, 0.14)',
    beam: 'linear-gradient(90deg, transparent 0%, rgba(16, 185, 129, 0.22) 35%, rgba(6, 182, 212, 0.26) 68%, transparent 100%)',
    studioKeyHex: 0xd1fae5,
    studioRimHex: 0x10b981,
  },
};

export const ARCHITECTURAL_LAYERS: LayerSpec[] = [
  {
    id: '01',
    title: 'Tissu SEG imprimé & film diffuseur',
    ceilingTitle: 'Diffuseur opale SKY lumineux (sans visuel)',
    floorTitle: 'Dalle verre trempé piéton (sans tissu)',
    subtitle: 'Graphisme à bord silicone sans pli · Montage sans outil en 15 min',
    ceilingSubtitle: 'Surface acrylique blanche diffusant des flux de couleur animés',
    floorSubtitle: 'Surface vitrée antidérapante résistante à la marche · Éclairage pur',
    rightMetric: (pose) =>
      pose.id === 'ceiling' ? 'SKY Opale' : pose.id === 'floor' ? 'Verre 12mm' : 'SEG 95 %',
  },
  {
    id: '02',
    title: 'Grille LED RGB dynamique brevetée',
    subtitle: '5 panneaux × 5 barres PCB haute densité · 12 effets programmables',
    rightMetric: (_pose, format) => `${format.ledPanelCount} panneaux`,
  },
  {
    id: '03',
    title: 'Cadre profilé aluminium & jonctions',
    floorTitle: 'Châssis aluminium encastrable & rampe biseautée',
    subtitle: 'Profilé 80 mm perforé · Connecteurs d’angle droit & palier intermédiaire',
    floorSubtitle: 'Profilé porteur 80 mm avec chanfrein d’accès antidérapant au sol',
    rightMetric: (_pose, format) => `${format.depthMm},0 mm`,
  },
  {
    id: '04',
    title: 'Contrôleur 5M-RGB & système de pose',
    subtitle: 'Boîtier PIXIATECH RF 2.4G · 5-24V DC · Câble blindé étanche',
    rightMetric: (pose) => pose.specBadge,
  },
];

export interface CameraTargetConfig {
  position: [number, number, number];
  target: [number, number, number];
}

export function clampExplodePercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function formatDimensionsSpaced(format: LightboxFormatSpec): string {
  const fmt = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${fmt(format.widthMm)} × ${fmt(format.heightMm)} mm`;
}

export function formatTopBadgeSpecs(
  format: LightboxFormatSpec,
  pose: InstallPoseSpec
): { kicker: string; details: string } {
  return {
    kicker: `${pose.modelPrefix} · ${pose.label}`,
    details: `${format.widthMm} × ${format.heightMm} × ${format.depthMm} mm · ${format.weightKg.toFixed(1)} kg · CRI 95 %`,
  };
}

export function getCameraPresetForScene(
  preset: CameraPresetId,
  format: LightboxFormatSpec,
  focusLayer: LayerId | null,
  pose: InstallPoseId = 'standing'
): CameraTargetConfig {
  const widthMeters = format.widthMm / 1000;
  const heightMeters = format.heightMm / 1000;

  if (focusLayer === '04') {
    if (pose === 'ceiling') {
      const ctrlX = widthMeters * 0.5 - 0.24;
      const ctrlZ = heightMeters * 0.2;
      return {
        position: [ctrlX + 0.52, 2.42, ctrlZ + 0.58],
        target: [ctrlX - 0.04, 1.98, ctrlZ - 0.04],
      };
    }
    const ctrlX = widthMeters * 0.5 + 0.34;
    return {
      position: [ctrlX + 0.24, 0.32, 0.46],
      target: [ctrlX, 0.04, 0.10],
    };
  }

  if (pose === 'ceiling') {
    const span = Math.max(widthMeters * 1.45, heightMeters * 1.25);
    const targetY = 1.42;
    switch (preset) {
      case 'front':
        return { position: [0, 0.72, span * 1.48], target: [0, targetY, 0] };
      case 'profile':
        return { position: [span * 1.52, 0.92, 0.25], target: [0, targetY, 0] };
      case 'back':
        return { position: [-widthMeters * 0.4, 0.84, -span * 1.48], target: [0, targetY, 0] };
      case 'threeQuarter':
      default:
        return { position: [span * 0.98, 0.82, span * 1.38], target: [0.02, targetY, 0] };
    }
  }

  if (pose === 'floor') {
    const span = Math.max(widthMeters * 1.35, heightMeters * 1.22);
    switch (preset) {
      case 'front':
        return { position: [0, span * 1.15, span * 1.25], target: [0, 0.04, 0] };
      case 'profile':
        return { position: [span * 1.45, span * 0.85, 0.15], target: [0, 0.04, 0] };
      case 'back':
        return { position: [-widthMeters * 0.35, span * 1.05, -span * 1.25], target: [0, 0.04, 0] };
      case 'threeQuarter':
      default:
        return { position: [span * 0.88, span * 0.95, span * 1.24], target: [0.05, 0.04, 0] };
    }
  }

  // Keep full stand + feet/controller clear between top HUD badge and bottom dock on compact screens
  const centerY = pose === 'wall' ? heightMeters * 0.45 : heightMeters * 0.39;
  const wallMultiplier = pose === 'wall' ? 1.24 : 1.14;
  const distanceScale = Math.max(widthMeters * 1.45, heightMeters * 1.25) * wallMultiplier;

  switch (preset) {
    case 'front':
      return {
        position: [0, centerY + 0.08, distanceScale * 1.68],
        target: [0, centerY, 0],
      };
    case 'profile':
      return {
        position: [distanceScale * 1.72, centerY + 0.08, 0.22],
        target: [0, centerY, 0],
      };
    case 'back':
      return {
        position: [-widthMeters * 0.45, centerY + 0.14, -distanceScale * 1.68],
        target: [0, centerY, 0],
      };
    case 'threeQuarter':
    default:
      return {
        position: [distanceScale * 1.02, centerY + 0.26, distanceScale * 1.54],
        target: [0.02, centerY, 0],
      };
  }
}
