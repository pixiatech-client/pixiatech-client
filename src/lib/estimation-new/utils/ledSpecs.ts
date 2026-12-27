import type {Estimation, LedScreenShape, ProductLine} from '@/lib/estimation-new/types/estimation';

export interface LedTechnicalSpecs {
  isDalle: boolean;
  shape: LedScreenShape;
  shapeLabel: string;
  widthM: number;
  heightM: number;
  surfaceM2: number;
  cols: number;
  rows: number;
  moduleCount: number;
  cabinetWidthMm: number;
  cabinetHeightMm: number;
  moduleDimensionsLabel: string;
  pixelPitchMm: number;
  pixelPitchLabel: string;
  resolutionW: number;
  resolutionH: number;
  resolutionLabel: string;
  maxPowerKw: number;
  avgPowerKw: number;
  breakerLabel: string;
  environment: 'Intérieur' | 'Semi-extérieur' | 'Extérieur';
  viewingDistanceLabel: string;
  curveAngleLeftDeg: number;
  curveAngleRightDeg: number;
  curveAngleLabel: string;
  isRental: boolean;
  projectTypeLabel: 'Location' | 'Vente';
  rentalPeriodLabel: string;
  rentalHoursLabel: string;
  eventLocation?: string;
  dimensionsCompactLabel: string;
}

const DEFAULT_CABINET_MM = 500;
const EPS = 1e-6;

export const LED_SHAPE_LABELS: Record<LedScreenShape, string> = {
  plat: 'Écran plat',
  incurve: 'Écran incurvé',
  '360': 'Écran 360°',
};

export const LED_SHAPE_SHORT_LABELS: Record<LedScreenShape, string> = {
  plat: 'Plat',
  incurve: 'Incurvé',
  '360': '360°',
};

/** Parse pixel pitch (e.g. "P1.9", "P1.953", "P2.6", "P3.9") from specs, name or reference. */
export function parsePixelPitchMm(line: Pick<ProductLine, 'specs' | 'name' | 'reference'>): {
  mm: number;
  label: string;
} {
  const haystack = `${line.specs ?? ''} ${line.name ?? ''} ${line.reference ?? ''}`;
  const match = haystack.match(/\bP(\d+(?:[.,]\d+)?)\b/i);
  if (match) {
    const raw = match[1].replace(',', '.');
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return {mm: parsed, label: `P${raw}`};
    }
  }
  return {mm: 2.6, label: 'P2.6'};
}

/** Detect indoor / semi-outdoor / outdoor from explicit environment or product specs/name/reference. */
export function parseEnvironment(
  line: Pick<ProductLine, 'specs' | 'name' | 'reference' | 'environment'>,
): 'Intérieur' | 'Semi-extérieur' | 'Extérieur' {
  if (line.environment === 'interieur') return 'Intérieur';
  if (line.environment === 'semi_exterieur') return 'Semi-extérieur';
  if (line.environment === 'exterieur') return 'Extérieur';
  const haystack = `${line.specs ?? ''} ${line.name ?? ''} ${line.reference ?? ''}`.toLowerCase();
  if (
    haystack.includes('semi-extérieur') ||
    haystack.includes('semi-exterieur') ||
    haystack.includes('semi ext')
  ) {
    return 'Semi-extérieur';
  }
  if (
    haystack.includes('outdoor') ||
    haystack.includes('extérieur') ||
    haystack.includes('exterieur') ||
    haystack.includes('ip65') ||
    haystack.includes('-out-')
  ) {
    return 'Extérieur';
  }
  return 'Intérieur';
}

/** Resolve cabinet width & height in mm, falling back to specs string or 500x500 mm. */
export function resolveCabinetSizeMm(
  line: Pick<ProductLine, 'widthMm' | 'heightMm' | 'specs'>,
): {widthMm: number; heightMm: number} {
  if (
    typeof line.widthMm === 'number' &&
    line.widthMm > 0 &&
    typeof line.heightMm === 'number' &&
    line.heightMm > 0
  ) {
    return {widthMm: line.widthMm, heightMm: line.heightMm};
  }
  const match = (line.specs ?? '').match(/(\d{3,4})\s*[×xX]\s*(\d{3,4})\s*mm/i);
  if (match) {
    const w = Number.parseInt(match[1], 10);
    const h = Number.parseInt(match[2], 10);
    if (w > 0 && h > 0) return {widthMm: w, heightMm: h};
  }
  return {widthMm: DEFAULT_CABINET_MM, heightMm: DEFAULT_CABINET_MM};
}

/** Format a number with French comma decimal if fractional. */
function formatMetricShort(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return `${rounded}`;
  return rounded.toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
}

/** Format YYYY-MM-DD as dd/MM/yyyy. */
function formatIsoDateFr(ymd?: string): string {
  if (!ymd) return '';
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return ymd;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Derive realistic default screen grid (cols × rows) when dimensions are not explicitly set.
 * Favors a clean landscape proportion close to 1.2–1.6:1 while multiplying exactly to `quantity` if possible.
 */
export function deriveDefaultGrid(
  quantity: number,
  cabinetWidthMm: number,
  cabinetHeightMm: number,
): {cols: number; rows: number} {
  const qty = Math.max(1, Math.round(quantity));
  const cabRatio = cabinetWidthMm / Math.max(1, cabinetHeightMm);
  const targetAspect = 1.4;

  let bestCols = qty;
  let bestRows = 1;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let rows = 1; rows <= qty; rows++) {
    if (qty % rows !== 0) continue;
    const cols = qty / rows;
    const aspect = (cols * cabRatio) / rows;
    const penalty = aspect < 0.85 ? 2 : 0;
    const score = Math.abs(Math.log(Math.max(0.1, aspect) / targetAspect)) + penalty;
    if (score < bestScore) {
      bestScore = score;
      bestCols = cols;
      bestRows = rows;
    }
  }

  // If qty is a large prime number, approximate a balanced rectangle rather than a 1×N strip
  if (bestRows === 1 && qty >= 7) {
    const approxRows = Math.max(1, Math.round(Math.sqrt((qty * cabRatio) / targetAspect)));
    const approxCols = Math.max(1, Math.ceil(qty / approxRows));
    return {cols: approxCols, rows: approxRows};
  }

  return {cols: bestCols, rows: bestRows};
}

/** Compute cabinet count (cols × rows) needed for a target width (m) and height (m). */
export function computeGridForDimensions(
  line: Pick<ProductLine, 'widthMm' | 'heightMm' | 'specs'>,
  widthM: number,
  heightM: number,
): {cols: number; rows: number; count: number; actualWidthM: number; actualHeightM: number} {
  const {widthMm, heightMm} = resolveCabinetSizeMm(line);
  const cabW = widthMm / 1000;
  const cabH = heightMm / 1000;
  const safeW = Math.max(cabW, Number.isFinite(widthM) ? widthM : cabW);
  const safeH = Math.max(cabH, Number.isFinite(heightM) ? heightM : cabH);
  const cols = Math.max(1, Math.ceil(safeW / cabW - EPS));
  const rows = Math.max(1, Math.ceil(safeH / cabH - EPS));
  return {
    cols,
    rows,
    count: cols * rows,
    actualWidthM: Number((cols * cabW).toFixed(2)),
    actualHeightM: Number((rows * cabH).toFixed(2)),
  };
}

/** Convenience wrapper returning the cabinet quantity required for a target width/height. */
export function computeCabinetCountForDimensions(
  line: Pick<ProductLine, 'widthMm' | 'heightMm' | 'specs'>,
  widthM: number,
  heightM: number,
): number {
  return computeGridForDimensions(line, widthM, heightM).count;
}

/** Recommended breaker rating for a given max active power (kW). */
export function computeRecommendedBreaker(maxPowerKw: number): string {
  // Single-phase 230V below ~3.6 kW; three-phase 400V (√3 × 400 ≈ 692.8 V, cos φ ≈ 0.96) above
  if (maxPowerKw <= 0) return '10A Monophasé';
  if (maxPowerKw <= 3.5) {
    const amps = Math.ceil((maxPowerKw * 1000) / 230);
    if (amps <= 10) return '10A Monophasé';
    if (amps <= 16) return '16A Monophasé';
    return '20A Monophasé';
  }
  const amps3P = Math.round((maxPowerKw * 1000) / (Math.sqrt(3) * 400 * 0.96));
  return `${Math.max(16, amps3P)}A Tripolaire`;
}

/** Viewing distance recommendation range based on pixel pitch (mm). */
export function computeViewingDistanceLabel(pixelPitchMm: number): string {
  const minM = Math.max(1, Math.round(pixelPitchMm * 0.65 * 10) / 10);
  const maxM = Math.max(Math.ceil(minM + 2), Math.round(pixelPitchMm * 2.6));
  const minStr = Number.isInteger(minM) ? `${minM}` : minM.toFixed(1).replace('.', ',');
  return `≈ ${minStr}–${maxM} m`;
}

/** Compute full technical specifications for a product line & its parent estimation. */
export function computeLedTechnicalSpecs(
  line: ProductLine,
  estimation?: Pick<Estimation, 'mode' | 'rentalPeriod'>,
): LedTechnicalSpecs {
  const isDalle = line.category === 'dalle';
  const {widthMm: cabinetWidthMm, heightMm: cabinetHeightMm} = resolveCabinetSizeMm(line);
  const cabW = cabinetWidthMm / 1000;
  const cabH = cabinetHeightMm / 1000;

  let cols: number;
  let rows: number;
  let widthM: number;
  let heightM: number;

  if (
    typeof line.screenWidthM === 'number' &&
    line.screenWidthM > 0 &&
    typeof line.screenHeightM === 'number' &&
    line.screenHeightM > 0
  ) {
    const grid = computeGridForDimensions(line, line.screenWidthM, line.screenHeightM);
    cols = grid.cols;
    rows = grid.rows;
    widthM = Number(line.screenWidthM.toFixed(2));
    heightM = Number(line.screenHeightM.toFixed(2));
  } else {
    const derived = deriveDefaultGrid(line.quantity, cabinetWidthMm, cabinetHeightMm);
    cols = derived.cols;
    rows = derived.rows;
    widthM = Number((cols * cabW).toFixed(2));
    heightM = Number((rows * cabH).toFixed(2));
  }

  const moduleCount = Math.max(1, Math.round(line.quantity));
  const surfaceM2 = isDalle
    ? Number((widthM * heightM).toFixed(2))
    : 0;

  const {mm: pixelPitchMm, label: pixelPitchLabel} = parsePixelPitchMm(line);
  const environment = parseEnvironment(line);

  // Resolution derived from physical size and pixel pitch (exact cabinet pitch math)
  const resolutionW = isDalle ? Math.round((widthM * 1000) / pixelPitchMm) : 0;
  const resolutionH = isDalle ? Math.round((heightM * 1000) / pixelPitchMm) : 0;

  // Typical real-world LED power densities: Indoor 600 W/m² max / 210 W/m² avg; Semi-outdoor 700 / 245; Outdoor 800 / 280 W/m²
  const maxWPerM2 =
    environment === 'Extérieur' ? 800 : environment === 'Semi-extérieur' ? 700 : 600;
  const avgWPerM2 =
    environment === 'Extérieur' ? 280 : environment === 'Semi-extérieur' ? 245 : 210;
  const maxPowerKw = isDalle ? Number(((surfaceM2 * maxWPerM2) / 1000).toFixed(1)) : 0;
  const avgPowerKw = isDalle ? Number(((surfaceM2 * avgWPerM2) / 1000).toFixed(1)) : 0;

  const shape: LedScreenShape = line.screenShape ?? 'plat';
  const curveAngleLeftDeg =
    shape === 'incurve' ? Math.max(0, Math.min(45, line.curveAngleLeftDeg ?? 0)) : 0;
  const curveAngleRightDeg =
    shape === 'incurve' ? Math.max(0, Math.min(45, line.curveAngleRightDeg ?? 0)) : 0;

  const isRental = estimation?.mode === 'location';
  const rentalPeriod = estimation?.rentalPeriod;
  const startFr = formatIsoDateFr(rentalPeriod?.startDate);
  const endFr = formatIsoDateFr(rentalPeriod?.endDate);
  const rentalPeriodLabel =
    startFr && endFr
      ? startFr === endFr
        ? startFr
        : `${startFr} - ${endFr}`
      : startFr || endFr || 'Non renseignée';
  const rentalHoursLabel =
    rentalPeriod?.startTime && rentalPeriod?.endTime
      ? `${rentalPeriod.startTime} à ${rentalPeriod.endTime}`
      : 'Non renseignés';

  return {
    isDalle,
    shape,
    shapeLabel: LED_SHAPE_LABELS[shape],
    widthM,
    heightM,
    surfaceM2,
    cols,
    rows,
    moduleCount,
    cabinetWidthMm,
    cabinetHeightMm,
    moduleDimensionsLabel: `${cabinetWidthMm} × ${cabinetHeightMm} mm`,
    pixelPitchMm,
    pixelPitchLabel,
    resolutionW,
    resolutionH,
    resolutionLabel: `${resolutionW} × ${resolutionH} pixels`,
    maxPowerKw,
    avgPowerKw,
    breakerLabel: computeRecommendedBreaker(maxPowerKw),
    environment,
    viewingDistanceLabel: computeViewingDistanceLabel(pixelPitchMm),
    curveAngleLeftDeg,
    curveAngleRightDeg,
    curveAngleLabel: `${curveAngleLeftDeg}° / ${curveAngleRightDeg}°`,
    isRental,
    projectTypeLabel: isRental ? 'Location' : 'Vente',
    rentalPeriodLabel,
    rentalHoursLabel,
    eventLocation: rentalPeriod?.eventLocation,
    dimensionsCompactLabel: `${formatMetricShort(widthM)}m × ${formatMetricShort(heightM)}m`,
  };
}
