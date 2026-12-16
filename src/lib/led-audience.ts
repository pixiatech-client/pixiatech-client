export interface LedAudienceInput {
  width: number;
  height: number;
  isCurved?: boolean;
  is360?: boolean;
  diameter?: number;
  pixelPitch?: string;
  viewingDistance?: string;
  environment?: 'interieur' | 'semi-exterieur' | 'exterieur';
}

export interface LedAudienceEstimate {
  minPeople: number;
  maxPeople: number;
  minDistanceM: number;
  maxDistanceM: number;
  surfaceSqm: number;
  isIndicative: boolean;
  usedPitch: boolean;
}

function parsePitchMm(pixelPitch?: string): number | null {
  if (!pixelPitch) return null;
  const match = pixelPitch.replace(',', '.').match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const val = parseFloat(match[1]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function roundAudienceCount(value: number): number {
  if (value <= 10) return Math.max(5, Math.round(value / 5) * 5);
  if (value < 100) return Math.round(value / 5) * 5;
  if (value < 500) return Math.round(value / 10) * 10;
  return Math.round(value / 25) * 25;
}

/**
 * Calibrated LED audience capacity estimate based on screen geometry,
 * pixel pitch minimum viewing distance, and comfortable legibility depth.
 * Returns an indicative range (minPeople - maxPeople), never a guaranteed room capacity.
 */
export function computeRecommendedLedAudience(input: LedAudienceInput): LedAudienceEstimate {
  const width = Math.max(0.5, Number(input.width) || 1);
  const height = Math.max(0.5, Number(input.height) || 1);
  const diameter = Math.max(1.0, Number(input.diameter) || 1);
  const is360 = Boolean(input.is360);
  const isCurved = Boolean(input.isCurved) && !is360;

  const effectiveWidth = is360 ? Math.PI * diameter : width;
  const surfaceSqm = Math.round(effectiveWidth * height * 100) / 100;

  const pitchMm = parsePitchMm(input.pixelPitch);
  const pitchMinDist = pitchMm ? Math.max(1.5, pitchMm * 0.9) : 2.0;
  const minDistanceM = Math.round(Math.max(pitchMinDist, height * 0.75) * 10) / 10;

  // Legibility depth scales with screen height & width, slightly wider in outdoor open spaces
  const envFactor = input.environment === 'exterieur' ? 1.15 : input.environment === 'semi-exterieur' ? 1.08 : 1.0;
  const rawMaxDist = Math.max(minDistanceM + 2.5, (height * 4.2 + effectiveWidth * 1.1) * envFactor);
  const maxDistanceM = Math.round(rawMaxDist * 10) / 10;

  // Usable viewing cone & practical crowd layout factor (aisles, front clearance)
  const coneRadians = is360 ? Math.PI * 2 : isCurved ? (125 * Math.PI) / 180 : (105 * Math.PI) / 180;
  const annularArea = 0.5 * coneRadians * (maxDistanceM * maxDistanceM - minDistanceM * minDistanceM);
  const usableViewingArea = Math.max(4, annularArea * 0.32);

  // Calibrated density: seated/spaced (0.35 pers/m²) to standing/event (0.72 pers/m²)
  // tempered by screen surface so very small screens don't overestimate
  const sizeScale = Math.min(1.25, Math.max(0.35, Math.sqrt(surfaceSqm) / 4.2));
  const rawMin = usableViewingArea * 0.28 * sizeScale;
  const rawMax = usableViewingArea * 0.56 * sizeScale;

  let minPeople = roundAudienceCount(rawMin);
  let maxPeople = roundAudienceCount(rawMax);
  if (maxPeople <= minPeople) {
    maxPeople = minPeople + (minPeople < 50 ? 10 : 20);
  }

  return {
    minPeople,
    maxPeople,
    minDistanceM,
    maxDistanceM,
    surfaceSqm,
    isIndicative: true,
    usedPitch: pitchMm !== null,
  };
}
