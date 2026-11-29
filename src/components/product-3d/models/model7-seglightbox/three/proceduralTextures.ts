import * as THREE from 'three';
import { InstallPoseId, LightboxFormatId, VisualPresetId } from '../config/lightboxConfig';

export interface SegCanvasRenderer {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  textureSecondary: THREE.CanvasTexture;
  isHeroLoaded: () => boolean;
  renderFrame: (
    timeSec: number,
    preset: VisualPresetId,
    animateRgb: boolean,
    poseId?: InstallPoseId,
    formatId?: LightboxFormatId
  ) => void;
  dispose: () => void;
}

const PERFUME_HERO_SRC = '/product-3d/model7-seglightbox/assets/aistudio/image_89899a75.png';
const OMBREE_HERO_SRC = '/product-3d/model7-seglightbox/assets/aistudio/image_0ba28c2e.png';
const AZUR_HERO_SRC = '/product-3d/model7-seglightbox/assets/aistudio/image_fc9082f2.png';
const SODA_HERO_SRC = '/product-3d/model7-seglightbox/assets/aistudio/image_2c23b823.png';
const CONTROLLER_TOP_STICKER_SRC = '/product-3d/model7-seglightbox/assets/aistudio/image_8564156b.png';

interface PerfumeContourAssets {
  photoCanvas: HTMLCanvasElement;
  orangeMaskCanvas: HTMLCanvasElement;
  orangeEdgeCanvas: HTMLCanvasElement;
  fxCanvas: HTMLCanvasElement;
  sweepCanvas: HTMLCanvasElement;
  capRect: { left: number; top: number; right: number; bottom: number };
  center: { x: number; y: number };
}

interface OmbreeBrownAssets {
  photoCanvas: HTMLCanvasElement;
  brownMaskCanvas: HTMLCanvasElement;
  bottleEdgeCanvas: HTMLCanvasElement;
  fxCanvas: HTMLCanvasElement;
  sweepCanvas: HTMLCanvasElement;
  center: { x: number; y: number };
}

interface AzurCrystalAssets {
  photoCanvas: HTMLCanvasElement;
  cyanMaskCanvas: HTMLCanvasElement;
  fxCanvas: HTMLCanvasElement;
  center: { x: number; y: number };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function drawCoverPhoto(img: HTMLImageElement, w: number, h: number): HTMLCanvasElement {
  const photoCanvas = document.createElement('canvas');
  photoCanvas.width = w;
  photoCanvas.height = h;
  const pCtx = photoCanvas.getContext('2d')!;
  pCtx.imageSmoothingEnabled = true;
  pCtx.imageSmoothingQuality = 'high';

  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const dx = (w - drawW) * 0.5;
  const dy = (h - drawH) * 0.5;
  pCtx.drawImage(img, dx, dy, drawW, drawH);
  return photoCanvas;
}

function buildPerfumeContourAssets(img: HTMLImageElement, w: number, h: number): PerfumeContourAssets {
  const photoCanvas = drawCoverPhoto(img, w, h);
  const pCtx = photoCanvas.getContext('2d')!;

  const srcData = pCtx.getImageData(0, 0, w, h);
  const src = srcData.data;
  const total = w * h;

  const luma = new Float32Array(total);
  const warmth = new Float32Array(total);

  const orangeMaskCanvas = document.createElement('canvas');
  orangeMaskCanvas.width = w;
  orangeMaskCanvas.height = h;
  const omCtx = orangeMaskCanvas.getContext('2d')!;
  const orangeImg = omCtx.createImageData(w, h);
  const oDst = orangeImg.data;

  // Measure tight pixel bounds of the crystal cap & rectangular glass body
  let bodyLeft = w * 0.30;
  let bodyRight = w * 0.71;
  let bodyTop = h * 0.42;
  let bodyBottom = h * 0.78;
  let capLeft = w * 0.34;
  let capRight = w * 0.67;
  let capTop = h * 0.30;
  let capBottom = h * 0.38;

  let bMinX = w, bMaxX = 0, bMinY = h, bMaxY = 0;
  let cMinX = w, cMaxX = 0, cMinY = h, cMaxY = 0;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const i = y * w + x;
      const p = i * 4;
      const r = src[p];
      const g = src[p + 1];
      const b = src[p + 2];

      const yLum = 0.299 * r + 0.587 * g + 0.114 * b;
      luma[i] = yLum;

      // Strict warm orange/amber threshold so dark shadows & neutral gray never get washed out
      const warmScore =
        r > 108 && r > g * 1.15 && g >= b * 1.38 && r - b > 52
          ? clamp01((r - b - 52) / 115) * clamp01((r - g * 0.75) / 85) * clamp01((r - 98) / 110)
          : 0;
      warmth[i] = warmScore;

      if (warmScore > 0.06) {
        oDst[p] = 255;
        oDst[p + 1] = 152;
        oDst[p + 2] = 24;
        oDst[p + 3] = Math.round(clamp01(warmScore * (0.35 + yLum / 360)) * 255);
      }

      if (nx > 0.26 && nx < 0.74) {
        if (ny >= 0.425 && ny <= 0.775 && (warmScore > 0.22 || yLum > 128)) {
          if (x < bMinX) bMinX = x;
          if (x > bMaxX) bMaxX = x;
          if (y < bMinY) bMinY = y;
          if (y > bMaxY) bMaxY = y;
        }
        if (ny >= 0.295 && ny <= 0.385 && yLum > 135) {
          if (x < cMinX) cMinX = x;
          if (x > cMaxX) cMaxX = x;
          if (y < cMinY) cMinY = y;
          if (y > cMaxY) cMaxY = y;
        }
      }
    }
  }
  omCtx.putImageData(orangeImg, 0, 0);

  if (bMaxX - bMinX > 120 && bMaxY - bMinY > 240) {
    bodyLeft = bMinX;
    bodyRight = bMaxX;
    bodyTop = bMinY;
    bodyBottom = bMaxY;
  }
  if (cMaxX - cMinX > 80 && cMaxY - cMinY > 50) {
    capLeft = cMinX;
    capRight = cMaxX;
    capTop = cMinY;
    capBottom = cMaxY;
  }

  // Crisp Sobel edge detector weighted toward orange contours & crystal cap rims
  const edgeRaw = new Float32Array(total);
  for (let y = 4; y < h - 4; y++) {
    const ny = y / h;
    for (let x = 4; x < w - 4; x++) {
      const i = y * w + x;
      const gx =
        -luma[i - w - 1] - 2 * luma[i - 1] - luma[i + w - 1] +
        luma[i - w + 1] + 2 * luma[i + 1] + luma[i + w + 1];
      const gy =
        -luma[i - w - 1] - 2 * luma[i - w] - luma[i - w + 1] +
        luma[i + w - 1] + 2 * luma[i + w] + luma[i + w + 1];
      const mag = Math.sqrt(gx * gx + gy * gy);

      const nearWarm = Math.max(
        warmth[i],
        warmth[i - 4],
        warmth[i + 4],
        warmth[i - w * 4],
        warmth[i + w * 4]
      );
      const nx = x / w;
      const onCapOrBottleRim =
        ny > 0.285 && ny < 0.795 && nx > 0.27 && nx < 0.74 && luma[i] > 145;

      if ((nearWarm > 0.08 || onCapOrBottleRim) && mag > 70) {
        const edgeBoost = nearWarm > 0.08 ? clamp01(nearWarm * 1.45) : 0.72;
        edgeRaw[i] = clamp01((mag - 70) / 185) * edgeBoost;
      }
    }
  }

  const orangeEdgeCanvas = document.createElement('canvas');
  orangeEdgeCanvas.width = w;
  orangeEdgeCanvas.height = h;
  const oeCtx = orangeEdgeCanvas.getContext('2d')!;
  const edgeImg = oeCtx.createImageData(w, h);
  const eDst = edgeImg.data;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const peak = Math.max(
        edgeRaw[i],
        edgeRaw[i - 1] * 0.6,
        edgeRaw[i + 1] * 0.6,
        edgeRaw[i - w] * 0.6,
        edgeRaw[i + w] * 0.6
      );
      if (peak > 0.05) {
        const p = i * 4;
        eDst[p] = 255;
        eDst[p + 1] = 188;
        eDst[p + 2] = 75;
        eDst[p + 3] = Math.round(clamp01(peak) * 255);
      }
    }
  }
  oeCtx.putImageData(edgeImg, 0, 0);

  const fxCanvas = document.createElement('canvas');
  fxCanvas.width = w;
  fxCanvas.height = h;
  const sweepCanvas = document.createElement('canvas');
  sweepCanvas.width = w;
  sweepCanvas.height = h;

  return {
    photoCanvas,
    orangeMaskCanvas,
    orangeEdgeCanvas,
    fxCanvas,
    sweepCanvas,
    capRect: { left: capLeft, top: capTop, right: capRight, bottom: capBottom },
    center: {
      x: (bodyLeft + bodyRight) * 0.5,
      y: (bodyTop + bodyBottom) * 0.52,
    },
  };
}

function buildOmbreeBrownAssets(img: HTMLImageElement, w: number, h: number): OmbreeBrownAssets {
  const photoCanvas = drawCoverPhoto(img, w, h);
  const pCtx = photoCanvas.getContext('2d')!;
  const src = pCtx.getImageData(0, 0, w, h).data;
  const total = w * h;

  const luma = new Float32Array(total);

  const brownMaskCanvas = document.createElement('canvas');
  brownMaskCanvas.width = w;
  brownMaskCanvas.height = h;
  const bmCtx = brownMaskCanvas.getContext('2d')!;
  const brownImg = bmCtx.createImageData(w, h);
  const bDst = brownImg.data;

  let bMinX = w, bMaxX = 0, bMinY = h, bMaxY = 0;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const i = y * w + x;
      const p = i * 4;
      const r = src[p];
      const g = src[p + 1];
      const b = src[p + 2];

      const yLum = 0.299 * r + 0.587 * g + 0.114 * b;
      luma[i] = yLum;

      // Isolate rich warm brown, sandstone, copper, and sunset amber tones while preserving pure blacks
      const brownScore =
        r > 64 && r > g * 1.12 && g >= b * 1.14 && r - b > 24
          ? clamp01((r - b - 24) / 110) * clamp01((r - 58) / 115)
          : 0;

      if (brownScore > 0.05) {
        bDst[p] = 206;
        bDst[p + 1] = 122;
        bDst[p + 2] = 48;
        bDst[p + 3] = Math.round(clamp01(brownScore * (0.4 + yLum / 320)) * 255);
      }

      // Detect tilted OMBREE bottle rim/highlight bounds to center the contour orbit accurately
      if (nx > 0.24 && nx < 0.76 && ny > 0.23 && ny < 0.72 && (brownScore > 0.18 || yLum > 95)) {
        if (x < bMinX) bMinX = x;
        if (x > bMaxX) bMaxX = x;
        if (y < bMinY) bMinY = y;
        if (y > bMaxY) bMaxY = y;
      }
    }
  }
  bmCtx.putImageData(brownImg, 0, 0);

  const centerX = bMaxX > bMinX ? (bMinX + bMaxX) * 0.5 : w * 0.5;
  const centerY = bMaxY > bMinY ? (bMinY + bMaxY) * 0.5 : h * 0.48;

  // Sobel contour detector focused tightly on the tilted OMBREE bottle ellipse
  const edgeRaw = new Float32Array(total);
  for (let y = 4; y < h - 4; y++) {
    const ny = y / h;
    for (let x = 4; x < w - 4; x++) {
      const nx = x / w;
      if (nx < 0.22 || nx > 0.78 || ny < 0.22 || ny > 0.73) continue;
      // Tilted ellipse gate matching bottle silhouette (-14 deg tilt)
      const dx = (nx - 0.49) / 0.24;
      const dy = (ny - 0.475) / 0.255;
      const cosA = 0.97;
      const sinA = 0.24;
      const rx = dx * cosA + dy * sinA;
      const ry = -dx * sinA + dy * cosA;
      if (rx * rx + ry * ry > 1.05) continue;

      const i = y * w + x;
      const gx =
        -luma[i - w - 1] - 2 * luma[i - 1] - luma[i + w - 1] +
        luma[i - w + 1] + 2 * luma[i + 1] + luma[i + w + 1];
      const gy =
        -luma[i - w - 1] - 2 * luma[i - w] - luma[i - w + 1] +
        luma[i + w - 1] + 2 * luma[i + w] + luma[i + w + 1];
      const mag = Math.sqrt(gx * gx + gy * gy);

      if (mag > 52) {
        const rimBoost = rx * rx + ry * ry > 0.36 ? 1.0 : 0.72;
        edgeRaw[i] = clamp01((mag - 52) / 160) * rimBoost;
      }
    }
  }

  const bottleEdgeCanvas = document.createElement('canvas');
  bottleEdgeCanvas.width = w;
  bottleEdgeCanvas.height = h;
  const beCtx = bottleEdgeCanvas.getContext('2d')!;
  const edgeImg = beCtx.createImageData(w, h);
  const eDst = edgeImg.data;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const peak = Math.max(
        edgeRaw[i],
        edgeRaw[i - 1] * 0.6,
        edgeRaw[i + 1] * 0.6,
        edgeRaw[i - w] * 0.6,
        edgeRaw[i + w] * 0.6
      );
      if (peak > 0.05) {
        const p = i * 4;
        eDst[p] = 245;
        eDst[p + 1] = 176;
        eDst[p + 2] = 92;
        eDst[p + 3] = Math.round(clamp01(peak) * 255);
      }
    }
  }
  beCtx.putImageData(edgeImg, 0, 0);

  const fxCanvas = document.createElement('canvas');
  fxCanvas.width = w;
  fxCanvas.height = h;
  const sweepCanvas = document.createElement('canvas');
  sweepCanvas.width = w;
  sweepCanvas.height = h;

  return {
    photoCanvas,
    brownMaskCanvas,
    bottleEdgeCanvas,
    fxCanvas,
    sweepCanvas,
    center: { x: centerX, y: centerY },
  };
}

function buildAzurCrystalAssets(img: HTMLImageElement, w: number, h: number): AzurCrystalAssets {
  const photoCanvas = drawCoverPhoto(img, w, h);
  const pCtx = photoCanvas.getContext('2d')!;
  const src = pCtx.getImageData(0, 0, w, h).data;

  const cyanMaskCanvas = document.createElement('canvas');
  cyanMaskCanvas.width = w;
  cyanMaskCanvas.height = h;
  const cmCtx = cyanMaskCanvas.getContext('2d')!;
  const cyanImg = cmCtx.createImageData(w, h);
  const cDst = cyanImg.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p = i * 4;
      const r = src[p];
      const g = src[p + 1];
      const b = src[p + 2];

      const yLum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Isolate icy cyan-blue geode crystals, bottle aura, and water glints strictly
      const cyanScore =
        b > 76 && b >= g * 0.88 && b > r * 1.24
          ? clamp01((b - r - 24) / 115) * clamp01((b - 68) / 135)
          : 0;

      if (cyanScore > 0.05) {
        cDst[p] = 56;
        cDst[p + 1] = 189;
        cDst[p + 2] = 248;
        cDst[p + 3] = Math.round(clamp01(cyanScore * (0.42 + yLum / 340)) * 255);
      }
    }
  }
  cmCtx.putImageData(cyanImg, 0, 0);

  const fxCanvas = document.createElement('canvas');
  fxCanvas.width = w;
  fxCanvas.height = h;

  return {
    photoCanvas,
    cyanMaskCanvas,
    fxCanvas,
    center: { x: w * 0.5, y: h * 0.44 },
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function createSegCanvasRenderer(
  renderer: THREE.WebGLRenderer,
  onHeroReady?: () => void
): SegCanvasRenderer {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  const canvasSecondary = document.createElement('canvas');
  canvasSecondary.width = 1024;
  canvasSecondary.height = 2048;
  const ctxSecondary = canvasSecondary.getContext('2d')!;

  const singleScratchCanvas = document.createElement('canvas');
  singleScratchCanvas.width = 1024;
  singleScratchCanvas.height = 2048;
  const singleScratchCtx = singleScratchCanvas.getContext('2d')!;

  const panoCanvas = document.createElement('canvas');
  panoCanvas.width = 1600;
  panoCanvas.height = 2000;
  const panoCtx = panoCanvas.getContext('2d')!;

  const featherCanvas = document.createElement('canvas');
  featherCanvas.width = 1000;
  featherCanvas.height = 2000;
  const featherCtx = featherCanvas.getContext('2d')!;

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAniso;
  texture.needsUpdate = true;

  const textureSecondary = new THREE.CanvasTexture(canvasSecondary);
  textureSecondary.colorSpace = THREE.SRGBColorSpace;
  textureSecondary.anisotropy = maxAniso;
  textureSecondary.needsUpdate = true;

  let perfumeAssets: PerfumeContourAssets | null = null;
  let ombreeAssets: OmbreeBrownAssets | null = null;
  let azurAssets: AzurCrystalAssets | null = null;
  let sodaPhotoCanvas: HTMLCanvasElement | null = null;
  let lastTimeSec = 0.4;
  let lastPreset: VisualPresetId = 'perfume';
  let lastAnimateRgb = true;
  let lastPoseId: InstallPoseId = 'standing';
  let lastFormatId: LightboxFormatId = '1x2m';
  let disposed = false;

  const triggerReadyRender = () => {
    renderFrame(lastTimeSec, lastPreset, lastAnimateRgb, lastPoseId, lastFormatId);
    onHeroReady?.();
  };

  const heroImg = new Image();
  heroImg.crossOrigin = 'anonymous';
  heroImg.onload = () => {
    if (disposed) return;
    perfumeAssets = buildPerfumeContourAssets(heroImg, canvas.width, canvas.height);
    triggerReadyRender();
  };
  heroImg.src = PERFUME_HERO_SRC;

  const ombreeImg = new Image();
  ombreeImg.crossOrigin = 'anonymous';
  ombreeImg.onload = () => {
    if (disposed) return;
    ombreeAssets = buildOmbreeBrownAssets(ombreeImg, canvas.width, canvas.height);
    triggerReadyRender();
  };
  ombreeImg.src = OMBREE_HERO_SRC;

  const azurImg = new Image();
  azurImg.crossOrigin = 'anonymous';
  azurImg.onload = () => {
    if (disposed) return;
    azurAssets = buildAzurCrystalAssets(azurImg, canvas.width, canvas.height);
    triggerReadyRender();
  };
  azurImg.src = AZUR_HERO_SRC;

  const sodaImg = new Image();
  sodaImg.crossOrigin = 'anonymous';
  sodaImg.onload = () => {
    if (disposed) return;
    sodaPhotoCanvas = drawCoverPhoto(sodaImg, canvas.width, canvas.height);
    triggerReadyRender();
  };
  sodaImg.src = SODA_HERO_SRC;

  const renderPerfumeFrame = (targetCtx: CanvasRenderingContext2D, t: number, w: number, h: number) => {
    if (!perfumeAssets) {
      const fallbackBg = targetCtx.createLinearGradient(0, 0, 0, h);
      fallbackBg.addColorStop(0, '#040302');
      fallbackBg.addColorStop(0.55, '#1D0D02');
      fallbackBg.addColorStop(1, '#040302');
      targetCtx.fillStyle = fallbackBg;
      targetCtx.fillRect(0, 0, w, h);
      return;
    }

    const {
      photoCanvas,
      orangeMaskCanvas,
      orangeEdgeCanvas,
      fxCanvas,
      sweepCanvas,
      capRect,
      center,
    } = perfumeAssets;

    // A. 100% razor-sharp luxury perfume photograph (preserving pure deep blacks)
    targetCtx.drawImage(photoCanvas, 0, 0);

    // B. Subtle warm burnt-orange shimmer strictly inside saturated orange areas
    const fxCtx = fxCanvas.getContext('2d')!;
    fxCtx.save();
    fxCtx.globalCompositeOperation = 'source-over';
    fxCtx.clearRect(0, 0, w, h);

    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
    const waveY = h * (0.56 + Math.sin(t * 1.45) * 0.22);
    const orangeGrad = fxCtx.createLinearGradient(0, waveY - 380, w, waveY + 380);
    orangeGrad.addColorStop(0, 'rgba(194, 65, 12, 0.14)');
    orangeGrad.addColorStop(0.38, 'rgba(234, 88, 12, 0.55)');
    orangeGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.85)');
    orangeGrad.addColorStop(0.64, 'rgba(234, 88, 12, 0.55)');
    orangeGrad.addColorStop(1, 'rgba(154, 52, 18, 0.14)');
    fxCtx.fillStyle = orangeGrad;
    fxCtx.fillRect(0, 0, w, h);

    const orbX = center.x + Math.sin(t * 1.8) * 110;
    const orbY = center.y + Math.cos(t * 1.3) * 145;
    const warmSpot = fxCtx.createRadialGradient(orbX, orbY, 20, orbX, orbY, 360);
    warmSpot.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
    warmSpot.addColorStop(0.45, 'rgba(249, 115, 22, 0.36)');
    warmSpot.addColorStop(1, 'rgba(249, 115, 22, 0)');
    fxCtx.fillStyle = warmSpot;
    fxCtx.fillRect(0, 0, w, h);

    fxCtx.globalCompositeOperation = 'destination-in';
    fxCtx.drawImage(orangeMaskCanvas, 0, 0);
    fxCtx.restore();

    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.globalAlpha = 0.20 + pulse * 0.14;
    targetCtx.drawImage(fxCanvas, 0, 0);
    targetCtx.restore();

    // C. Crisp orbiting contour light ("une lumière qui va faire le tour des contours")
    const swCtx = sweepCanvas.getContext('2d')!;
    swCtx.save();
    swCtx.globalCompositeOperation = 'source-over';
    swCtx.clearRect(0, 0, w, h);

    const angle = (t * 2.35) % (Math.PI * 2);
    const conic = swCtx.createConicGradient(angle, center.x, center.y);
    conic.addColorStop(0.0, 'rgba(255, 253, 240, 1.0)');
    conic.addColorStop(0.03, 'rgba(253, 224, 71, 0.96)');
    conic.addColorStop(0.10, 'rgba(249, 115, 22, 0.78)');
    conic.addColorStop(0.18, 'rgba(234, 88, 12, 0.04)');
    conic.addColorStop(0.45, 'rgba(234, 88, 12, 0.04)');
    conic.addColorStop(0.50, 'rgba(255, 250, 235, 1.0)');
    conic.addColorStop(0.53, 'rgba(251, 191, 36, 0.94)');
    conic.addColorStop(0.60, 'rgba(249, 115, 22, 0.72)');
    conic.addColorStop(0.68, 'rgba(234, 88, 12, 0.04)');
    conic.addColorStop(0.95, 'rgba(251, 146, 60, 0.24)');
    conic.addColorStop(1.0, 'rgba(255, 253, 240, 1.0)');
    swCtx.fillStyle = conic;
    swCtx.fillRect(0, 0, w, h);

    // Rising upward sparkle band across the floating amber droplets
    const dropletWaveY = capRect.top - ((t * 340) % (capRect.top + 60));
    const dropBand = swCtx.createLinearGradient(0, dropletWaveY - 110, 0, dropletWaveY + 110);
    dropBand.addColorStop(0, 'rgba(255, 180, 70, 0)');
    dropBand.addColorStop(0.5, 'rgba(255, 250, 225, 1.0)');
    dropBand.addColorStop(1, 'rgba(255, 180, 70, 0)');
    swCtx.fillStyle = dropBand;
    swCtx.fillRect(0, 0, w, capRect.top + 20);

    swCtx.globalCompositeOperation = 'destination-in';
    swCtx.drawImage(orangeEdgeCanvas, 0, 0);
    swCtx.restore();

    // Crisp edge tracer + subtle tight glow (zero milky wash)
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.filter = 'blur(1.5px)';
    targetCtx.globalAlpha = 0.42;
    targetCtx.drawImage(sweepCanvas, 0, 0);
    targetCtx.filter = 'none';
    targetCtx.globalAlpha = 0.92;
    targetCtx.drawImage(sweepCanvas, 0, 0);
    targetCtx.restore();
  };

  const renderFizzCocaFrame = (targetCtx: CanvasRenderingContext2D, t: number, w: number, h: number) => {
    if (sodaPhotoCanvas) {
      // Exact reference Coca-Cola studio photo at full 1024x2048 crispness
      targetCtx.drawImage(sodaPhotoCanvas, 0, 0);
    } else {
      const bg = targetCtx.createRadialGradient(w * 0.5, h * 0.5, 80, w * 0.5, h * 0.5, h * 0.62);
      bg.addColorStop(0, '#DC2626');
      bg.addColorStop(0.55, '#7F1D1D');
      bg.addColorStop(1, '#2B0404');
      targetCtx.fillStyle = bg;
      targetCtx.fillRect(0, 0, w, h);
    }

    // Effervescent rising golden-white bubbles ("avec le même effet de bulle")
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 48; i++) {
      const speed = 155 + (i % 5) * 42;
      const px = ((i * 149 + Math.sin(t * 1.6 + i) * 14) % (w - 80)) + 40;
      const py = h - ((i * 223 + t * speed) % (h + 40));
      const r = 3.5 + (i % 5) * 1.4;
      const alpha = 0.42 + 0.34 * Math.sin(t * 3.1 + i * 0.9);

      // Soft glowing bubble rim
      targetCtx.fillStyle = `rgba(254, 240, 138, ${alpha.toFixed(3)})`;
      targetCtx.beginPath();
      targetCtx.arc(px, py, r, 0, Math.PI * 2);
      targetCtx.fill();

      // Tiny crisp specular core inside larger bubbles
      if (i % 2 === 0) {
        targetCtx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.9).toFixed(3)})`;
        targetCtx.beginPath();
        targetCtx.arc(px - r * 0.28, py - r * 0.28, r * 0.32, 0, Math.PI * 2);
        targetCtx.fill();
      }
    }
    targetCtx.restore();
  };

  const renderOmbreeFrame = (targetCtx: CanvasRenderingContext2D, t: number, w: number, h: number) => {
    if (!ombreeAssets) {
      const bg = targetCtx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0C0703');
      bg.addColorStop(0.55, '#451A03');
      bg.addColorStop(1, '#1C0E05');
      targetCtx.fillStyle = bg;
      targetCtx.fillRect(0, 0, w, h);
      return;
    }

    const { photoCanvas, brownMaskCanvas, bottleEdgeCanvas, fxCanvas, sweepCanvas, center } =
      ombreeAssets;

    // A. Full-detail desert OMBREE photograph
    targetCtx.drawImage(photoCanvas, 0, 0);

    // B. Warm brown/bronze/sandstone shimmer strictly masked to warm desert & amber regions
    const fxCtx = fxCanvas.getContext('2d')!;
    fxCtx.save();
    fxCtx.globalCompositeOperation = 'source-over';
    fxCtx.clearRect(0, 0, w, h);

    const pulse = 0.5 + 0.5 * Math.sin(t * 2.1);
    const waveX = w * (0.5 + Math.sin(t * 1.15) * 0.25);
    const waveY = h * (0.58 + Math.cos(t * 1.35) * 0.16);

    const brownGlow = fxCtx.createRadialGradient(waveX, waveY, 24, waveX, waveY, w * 0.62);
    brownGlow.addColorStop(0, 'rgba(217, 119, 6, 0.88)');
    brownGlow.addColorStop(0.42, 'rgba(180, 83, 9, 0.58)');
    brownGlow.addColorStop(0.8, 'rgba(120, 53, 15, 0.28)');
    brownGlow.addColorStop(1, 'rgba(69, 26, 3, 0)');
    fxCtx.fillStyle = brownGlow;
    fxCtx.fillRect(0, 0, w, h);

    fxCtx.globalCompositeOperation = 'destination-in';
    fxCtx.drawImage(brownMaskCanvas, 0, 0);
    fxCtx.restore();

    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.globalAlpha = 0.22 + pulse * 0.15;
    targetCtx.drawImage(fxCanvas, 0, 0);
    targetCtx.restore();

    // C. Orbiting copper-amber contour sweep tracing around the tilted OMBREE bottle
    const swCtx = sweepCanvas.getContext('2d')!;
    swCtx.save();
    swCtx.globalCompositeOperation = 'source-over';
    swCtx.clearRect(0, 0, w, h);

    const angle = (t * 2.15) % (Math.PI * 2);
    const conic = swCtx.createConicGradient(angle, center.x, center.y);
    conic.addColorStop(0.0, 'rgba(255, 244, 214, 1.0)');
    conic.addColorStop(0.04, 'rgba(245, 158, 11, 0.94)');
    conic.addColorStop(0.12, 'rgba(180, 83, 9, 0.72)');
    conic.addColorStop(0.22, 'rgba(120, 53, 15, 0.08)');
    conic.addColorStop(0.45, 'rgba(120, 53, 15, 0.08)');
    conic.addColorStop(0.50, 'rgba(255, 240, 200, 1.0)');
    conic.addColorStop(0.54, 'rgba(245, 158, 11, 0.90)');
    conic.addColorStop(0.62, 'rgba(180, 83, 9, 0.65)');
    conic.addColorStop(0.72, 'rgba(120, 53, 15, 0.08)');
    conic.addColorStop(0.95, 'rgba(217, 119, 6, 0.28)');
    conic.addColorStop(1.0, 'rgba(255, 244, 214, 1.0)');
    swCtx.fillStyle = conic;
    swCtx.fillRect(0, 0, w, h);

    swCtx.globalCompositeOperation = 'destination-in';
    swCtx.drawImage(bottleEdgeCanvas, 0, 0);
    swCtx.restore();

    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.filter = 'blur(1.5px)';
    targetCtx.globalAlpha = 0.45;
    targetCtx.drawImage(sweepCanvas, 0, 0);
    targetCtx.filter = 'none';
    targetCtx.globalAlpha = 0.92;
    targetCtx.drawImage(sweepCanvas, 0, 0);
    targetCtx.restore();
  };

  const renderAzurFrame = (targetCtx: CanvasRenderingContext2D, t: number, w: number, h: number) => {
    if (!azurAssets) {
      const bg = targetCtx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#020617');
      bg.addColorStop(0.5, '#0369A1');
      bg.addColorStop(1, '#020617');
      targetCtx.fillStyle = bg;
      targetCtx.fillRect(0, 0, w, h);
      return;
    }

    const { photoCanvas, cyanMaskCanvas, fxCanvas, center } = azurAssets;

    // A. Full-detail VIVEA ice-crystal photograph
    targetCtx.drawImage(photoCanvas, 0, 0);

    // B. Animated icy cyan-blue background & geode aura matching exact original colors (#38BDF8 / #0EA5E9)
    const fxCtx = fxCanvas.getContext('2d')!;
    fxCtx.save();
    fxCtx.globalCompositeOperation = 'source-over';
    fxCtx.clearRect(0, 0, w, h);

    const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
    const auraR = w * (0.42 + Math.sin(t * 1.4) * 0.08);
    const auraGrad = fxCtx.createRadialGradient(
      center.x + Math.sin(t * 1.1) * 45,
      center.y + Math.cos(t * 0.9) * 55,
      20,
      center.x,
      center.y,
      auraR
    );
    auraGrad.addColorStop(0, 'rgba(186, 230, 253, 0.92)');
    auraGrad.addColorStop(0.35, 'rgba(56, 189, 248, 0.78)');
    auraGrad.addColorStop(0.75, 'rgba(14, 165, 233, 0.36)');
    auraGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    fxCtx.fillStyle = auraGrad;
    fxCtx.fillRect(0, 0, w, h);

    // Shimmer wave sweeping vertically through top & bottom crystal geodes
    const waveY = h * (0.5 + Math.sin(t * 1.55) * 0.24);
    const crystalBand = fxCtx.createLinearGradient(0, waveY - 260, 0, waveY + 260);
    crystalBand.addColorStop(0, 'rgba(14, 165, 233, 0.08)');
    crystalBand.addColorStop(0.5, 'rgba(125, 211, 252, 0.68)');
    crystalBand.addColorStop(1, 'rgba(14, 165, 233, 0.08)');
    fxCtx.fillStyle = crystalBand;
    fxCtx.fillRect(0, 0, w, h);

    fxCtx.globalCompositeOperation = 'destination-in';
    fxCtx.drawImage(cyanMaskCanvas, 0, 0);
    fxCtx.restore();

    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.globalAlpha = 0.24 + pulse * 0.14;
    targetCtx.drawImage(fxCanvas, 0, 0);
    targetCtx.restore();

    // C. Sparkling icy cyan aura particles around the bottle (same #38BDF8/#7DD3FC palette, keeping bottle text crisp)
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 42; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const laneOffset = 135 + ((i * 37) % 190);
      const px = w * 0.5 + side * laneOffset + Math.sin(t * 1.7 + i) * 14;
      const py = h * 0.28 + ((h * 0.44 - ((t * (55 + (i % 4) * 20) + i * 71) % (h * 0.44))));
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 3.8 + i * 1.3));
      const r = 2.2 + (i % 4) * 1.1;

      targetCtx.fillStyle = `rgba(56, 189, 248, ${(twinkle * 0.68).toFixed(3)})`;
      targetCtx.beginPath();
      targetCtx.arc(px, py, r * 1.6, 0, Math.PI * 2);
      targetCtx.fill();

      targetCtx.fillStyle = `rgba(224, 242, 254, ${(twinkle * 0.85).toFixed(3)})`;
      targetCtx.beginPath();
      targetCtx.arc(px, py, r * 0.65, 0, Math.PI * 2);
      targetCtx.fill();
    }
    targetCtx.restore();
  };

  const renderPresetToCtx = (
    targetCtx: CanvasRenderingContext2D,
    t: number,
    w: number,
    h: number,
    preset: VisualPresetId
  ) => {
    targetCtx.clearRect(0, 0, w, h);
    if (preset === 'perfume') {
      renderPerfumeFrame(targetCtx, t, w, h);
    } else if (preset === 'amber_bottle') {
      renderOmbreeFrame(targetCtx, t, w, h);
    } else if (preset === 'azur_bottle') {
      renderAzurFrame(targetCtx, t, w, h);
    } else {
      renderFizzCocaFrame(targetCtx, t, w, h);
    }
  };

  // Pure moving color light field for SKY Ceiling Panel & Walkable Floor Tile ("pas de dessin, seulement une couleur qui bouge")
  const renderDynamicLightField = (
    targetCtx: CanvasRenderingContext2D,
    t: number,
    w: number,
    h: number,
    preset: VisualPresetId,
    poseId: InstallPoseId
  ) => {
    const palettes: Record<VisualPresetId, [string, string, string, string]> = {
      perfume: ['#1E0B02', '#9A3412', '#F59E0B', '#FEF08A'],
      amber_bottle: ['#1A0B04', '#78350F', '#D97706', '#FDE68A'],
      azur_bottle: ['#031527', '#0369A1', '#38BDF8', '#E0F2FE'],
      fizz_bottle: ['#220408', '#991B1B', '#EF4444', '#FDBA74'],
    };
    const [deep, mid, rawBright, rawPeak] = palettes[preset] ?? palettes.perfume;
    const bright = rawBright || mid || '#F59E0B';
    const peak = rawPeak || bright || '#FEF08A';

    const base = targetCtx.createLinearGradient(0, 0, w, h);
    base.addColorStop(0, deep);
    base.addColorStop(0.5, mid);
    base.addColorStop(1, deep);
    targetCtx.fillStyle = base;
    targetCtx.fillRect(0, 0, w, h);

    // Sweeping luminous sky / floor waves
    for (let i = 0; i < 4; i++) {
      const cx = w * (0.5 + Math.sin(t * (0.65 + i * 0.22) + i * 1.4) * 0.38);
      const cy = h * (0.5 + Math.cos(t * (0.55 + i * 0.18) + i * 1.1) * 0.38);
      const rad = Math.max(w, h) * (0.42 + 0.14 * Math.sin(t * 1.3 + i));
      const g = targetCtx.createRadialGradient(cx, cy, 12, cx, cy, rad);
      g.addColorStop(0, i % 2 === 0 ? peak : bright);
      g.addColorStop(0.45, bright);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      targetCtx.save();
      targetCtx.globalCompositeOperation = 'screen';
      targetCtx.globalAlpha = 0.56;
      targetCtx.fillStyle = g;
      targetCtx.fillRect(0, 0, w, h);
      targetCtx.restore();
    }

    // Traveling diagonal light band
    const shift = ((t * 0.24) % 1.4) - 0.2;
    const beam = targetCtx.createLinearGradient(w * (shift - 0.35), 0, w * (shift + 0.35), h);
    beam.addColorStop(0, 'rgba(255,255,255,0)');
    beam.addColorStop(0.5, peak);
    beam.addColorStop(1, 'rgba(255,255,255,0)');
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'lighter';
    targetCtx.globalAlpha = 0.28;
    targetCtx.fillStyle = beam;
    targetCtx.fillRect(0, 0, w, h);
    targetCtx.restore();

    // Subtle diffuser texture: frosted opal perimeter vignette (ceiling) or walkable glass tile grid (floor)
    targetCtx.save();
    if (poseId === 'floor') {
      targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      targetCtx.lineWidth = 3;
      const step = 256;
      for (let gx = step; gx < w; gx += step) {
        targetCtx.beginPath();
        targetCtx.moveTo(gx, 0);
        targetCtx.lineTo(gx, h);
        targetCtx.stroke();
      }
      for (let gy = step; gy < h; gy += step) {
        targetCtx.beginPath();
        targetCtx.moveTo(0, gy);
        targetCtx.lineTo(w, gy);
        targetCtx.stroke();
      }
    }
    const edgeGlow = targetCtx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.25,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.68
    );
    edgeGlow.addColorStop(0, 'rgba(255,255,255,0.08)');
    edgeGlow.addColorStop(1, 'rgba(0,0,0,0.28)');
    targetCtx.fillStyle = edgeGlow;
    targetCtx.fillRect(0, 0, w, h);
    targetCtx.restore();
  };

  // Single unified panoramic photo spanning both caissons of 2x2.5m without duplicating the product
  const renderPanoramicToDual = (t: number, preset: VisualPresetId) => {
    const pw = panoCanvas.width; // 1600
    const ph = panoCanvas.height; // 2000

    renderPresetToCtx(singleScratchCtx, t, canvas.width, canvas.height, preset);

    // 1. Seamless studio backdrop extended from the photo's own ambient colors
    panoCtx.save();
    panoCtx.clearRect(0, 0, pw, ph);
    panoCtx.filter = 'blur(36px)';
    panoCtx.drawImage(singleScratchCanvas, -80, -40, pw + 160, ph + 80);
    panoCtx.filter = 'none';
    if (preset !== 'fizz_bottle') {
      panoCtx.fillStyle = 'rgba(0, 0, 0, 0.34)';
      panoCtx.fillRect(0, 0, pw, ph);
    }
    panoCtx.restore();

    // 2. Feathered full-height hero image centered cleanly across the twin panels
    featherCtx.save();
    featherCtx.globalCompositeOperation = 'source-over';
    featherCtx.clearRect(0, 0, 1000, 2000);
    featherCtx.drawImage(singleScratchCanvas, 0, 0, 1000, 2000);

    featherCtx.globalCompositeOperation = 'destination-in';
    const maskGrad = featherCtx.createLinearGradient(0, 0, 1000, 0);
    maskGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
    maskGrad.addColorStop(0.14, 'rgba(0,0,0,1)');
    maskGrad.addColorStop(0.86, 'rgba(0,0,0,1)');
    maskGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
    featherCtx.fillStyle = maskGrad;
    featherCtx.fillRect(0, 0, 1000, 2000);
    featherCtx.restore();

    panoCtx.drawImage(featherCanvas, 300, 0);

    // 3. Slice seamlessly into left (0..800) and right (800..1600) panel textures
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(panoCanvas, 0, 0, 800, 2000, 0, 0, canvas.width, canvas.height);

    ctxSecondary.clearRect(0, 0, canvasSecondary.width, canvasSecondary.height);
    ctxSecondary.drawImage(panoCanvas, 800, 0, 800, 2000, 0, 0, canvasSecondary.width, canvasSecondary.height);
  };

  const renderFrame = (
    timeSec: number,
    preset: VisualPresetId,
    animateRgb: boolean,
    poseId: InstallPoseId = 'standing',
    formatId: LightboxFormatId = '1x2m'
  ) => {
    lastTimeSec = timeSec;
    lastPreset = preset;
    lastAnimateRgb = animateRgb;
    lastPoseId = poseId;
    lastFormatId = formatId;

    const w = canvas.width;
    const h = canvas.height;
    const t = animateRgb ? timeSec : 0.4;
    const isDual = formatId === '2x2m' || formatId === '2x2.5m';

    if (poseId === 'ceiling' || poseId === 'floor') {
      if (isDual) {
        panoCtx.clearRect(0, 0, panoCanvas.width, panoCanvas.height);
        renderDynamicLightField(panoCtx, t, panoCanvas.width, panoCanvas.height, preset, poseId);
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(panoCanvas, 0, 0, 800, 2000, 0, 0, w, h);
        ctxSecondary.clearRect(0, 0, w, h);
        ctxSecondary.drawImage(panoCanvas, 800, 0, 800, 2000, 0, 0, w, h);
        textureSecondary.needsUpdate = true;
      } else {
        ctx.clearRect(0, 0, w, h);
        renderDynamicLightField(ctx, t, w, h, preset, poseId);
      }
      texture.needsUpdate = true;
      return;
    }

    if (formatId === '2x2m') {
      // 2x2m: Two distinct visuals side-by-side — Perfume (left) & Blue Azur VIVEA (right)
      renderPresetToCtx(ctx, t, w, h, 'perfume');
      renderPresetToCtx(ctxSecondary, t, w, h, 'azur_bottle');
      textureSecondary.needsUpdate = true;
    } else if (formatId === '2x2.5m') {
      // 2x2.5m: Single unified photo of the selected product spanning both panels
      renderPanoramicToDual(t, preset);
      textureSecondary.needsUpdate = true;
    } else {
      renderPresetToCtx(ctx, t, w, h, preset);
    }

    texture.needsUpdate = true;
  };

  renderFrame(0.4, 'perfume', true, 'standing', '1x2m');

  return {
    canvas,
    texture,
    textureSecondary,
    isHeroLoaded: () => perfumeAssets !== null,
    renderFrame,
    dispose: () => {
      disposed = true;
      texture.dispose();
      textureSecondary.dispose();
    },
  };
}

export function createControllerTopStickerTexture(
  renderer: THREE.WebGLRenderer,
  onReady?: () => void
): THREE.Texture {
  const loader = new THREE.TextureLoader();
  const tex = loader.load(CONTROLLER_TOP_STICKER_SRC, () => {
    tex.needsUpdate = true;
    onReady?.();
  });
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

export function createBrushedAluminumBumpMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const v = 112 + Math.floor(Math.sin(y * 1.9) * 14 + (Math.random() - 0.5) * 24);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 256, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 6);
  tex.needsUpdate = true;
  return tex;
}

export function createPerforatedRailMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Clean satin anodized aluminum profile face (Image 1)
  const grad = ctx.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, '#B8C0CC');
  grad.addColorStop(0.18, '#DCE1E8');
  grad.addColorStop(0.5, '#E7EBF0');
  grad.addColorStop(0.82, '#D5DBE3');
  grad.addColorStop(1, '#AEB6C2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);

  // Subtle recessed edge chamfer lines
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(3, 0, 2, 512);
  ctx.fillRect(59, 0, 2, 512);

  // Subtle micro-perforation slots along center axis
  ctx.fillStyle = 'rgba(30, 41, 59, 0.35)';
  for (let y = 24; y < 496; y += 32) {
    drawRoundedRect(ctx, 28, y, 8, 5, 1.5);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.needsUpdate = true;
  return tex;
}

export function createControllerLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Brushed silver aluminum outer margin
  const aluGrad = ctx.createLinearGradient(0, 0, 0, 512);
  aluGrad.addColorStop(0, '#CBD5E1');
  aluGrad.addColorStop(0.5, '#E2E8F0');
  aluGrad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = aluGrad;
  ctx.fillRect(0, 0, 1024, 512);

  // Glossy black specification sticker bordered in bright amber-gold (Image 2)
  ctx.fillStyle = '#090B10';
  drawRoundedRect(ctx, 38, 42, 948, 428, 12);
  ctx.fill();

  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 6;
  drawRoundedRect(ctx, 38, 42, 948, 428, 12);
  ctx.stroke();

  // Left title block (cyan brand gradient + bold model code)
  const brandGrad = ctx.createLinearGradient(72, 90, 320, 90);
  brandGrad.addColorStop(0, '#38BDF8');
  brandGrad.addColorStop(1, '#60A5FA');
  ctx.fillStyle = brandGrad;
  ctx.font = '800 44px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('PIXIATECH', 72, 124);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 34px "JetBrains Mono", monospace';
  ctx.fillText('PXT-RGB-K1', 72, 178);

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 19px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('DYNAMIC RGB SYSTEM', 72, 214);
  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('Lightbox: 1000x2000x80mm', 72, 248);
  ctx.fillText('Input: 24V DC · Multi-Sync', 72, 276);

  // Subtle horizontal divider above compliance badges
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 376);
  ctx.lineTo(952, 376);
  ctx.stroke();

  // Right spec grid with miniature red/amber icons matching Image 2
  const rows = [
    { x: 430, y: 112, dot: '#FACC15', text: 'Built-in TF card animations' },
    { x: 430, y: 162, dot: '#FACC15', text: 'Indoor dynamic LED display' },
    { x: 430, y: 212, dot: '#EF4444', text: 'Red button: switch programs' },
    { x: 430, y: 262, dot: '#38BDF8', text: '8mm sync master / backup' },
    { x: 430, y: 312, dot: '#FACC15', text: 'Short-circuit & overvoltage' },
  ];
  rows.forEach((r) => {
    ctx.fillStyle = r.dot;
    ctx.beginPath();
    ctx.arc(r.x, r.y - 6, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F1F5F9';
    ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(r.text, r.x + 22, r.y);
  });

  // Bottom compliance logos strip (CE RoHS FCC BIS UKCA)
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '800 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CE     RoHS     FCC     BIS     UKCA', 72, 434);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Stamped front faceplate texture ("LED  TF  MODE") matching Image 2
 */
export function createControllerFaceplateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const plateGrad = ctx.createLinearGradient(0, 0, 512, 256);
  plateGrad.addColorStop(0, '#D4DCE6');
  plateGrad.addColorStop(0.5, '#E8EDF3');
  plateGrad.addColorStop(1, '#BCC5D1');
  ctx.fillStyle = plateGrad;
  ctx.fillRect(0, 0, 512, 256);

  // Fine brushed aluminum border
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 504, 248);

  // Stamped laser-etched labels along the top margin matching Image 2 ("LED   TF   MODE")
  ctx.fillStyle = '#475569';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('LED', 112, 40);
  ctx.fillText('TF', 256, 40);
  ctx.fillText('MODE', 398, 40);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Image 1 (SN-DG-2835-1709) horizontal aluminum LED PCB strip texture:
 * Metallic off-white PCB trace substrate, copper +12V/GND end pads,
 * central black driver IC & resistors, and vertical rail grommets.
 */
export function createLedBarPcbTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  // Brushed light aluminum PCB body
  const pcbGrad = ctx.createLinearGradient(0, 0, 0, 64);
  pcbGrad.addColorStop(0, '#D6DAE2');
  pcbGrad.addColorStop(0.5, '#EEF0F4');
  pcbGrad.addColorStop(1, '#C5CAD4');
  ctx.fillStyle = pcbGrad;
  ctx.fillRect(0, 0, 512, 64);

  // Subtle top & bottom bevel lines
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.fillRect(0, 0, 512, 2);
  ctx.fillRect(0, 62, 512, 2);

  // Copper +12V / DO / GND solder pads on left and right ends
  const drawPads = (xStart: number) => {
    ctx.fillStyle = '#B45309';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(xStart, 10 + i * 16, 12, 10);
    }
    ctx.fillStyle = '#334155';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText('+12V', xStart + 18, 22);
    ctx.fillText('GND', xStart + 18, 48);
  };
  drawPads(8);
  drawPads(468);

  // Two black circular mounting grommets aligned with vertical tracks
  [92, 420].forEach((gx) => {
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(gx, 32, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.arc(gx, 32, 5.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Silkscreen part code (Image 1)
  ctx.fillStyle = '#334155';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText('PXT-DG-2835-1709', 124, 36);

  // Central black IC driver package + tiny SMD components
  ctx.fillStyle = '#0F172A';
  drawRoundedRect(ctx, 246, 16, 20, 32, 2);
  ctx.fill();
  ctx.fillStyle = '#94A3B8';
  for (let p = 0; p < 5; p++) {
    ctx.fillRect(241, 18 + p * 6, 4, 3);
    ctx.fillRect(267, 18 + p * 6, 4, 3);
  }

  // Tiny SMD resistor dots along strip
  for (let x = 56; x < 458; x += 28) {
    if (Math.abs(x - 92) < 16 || Math.abs(x - 256) < 22 || Math.abs(x - 420) < 16) continue;
    ctx.fillStyle = '#475569';
    ctx.fillRect(x - 4, 28, 8, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Architectural modular charcoal tiled wall texture matching Capture 4 (MURAL mode)
 */
export function createWallPanelTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = w;
  albedoCanvas.height = h;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Matte slate-charcoal architectural wall tiles
  const cols = 4;
  const rows = 4;
  const tileW = w / cols;
  const tileH = h / rows;

  ctx.fillStyle = '#212630';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#D0D0D0';
  bCtx.fillRect(0, 0, w, h);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = 31 + ((r * 3 + c * 5) % 5);
      ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 12})`;
      ctx.fillRect(c * tileW + 3, r * tileH + 3, tileW - 6, tileH - 6);
    }
  }

  // Crisp recessed panel joints
  ctx.strokeStyle = '#0D1016';
  ctx.lineWidth = 4;
  bCtx.strokeStyle = '#202020';
  bCtx.lineWidth = 5;
  for (let c = 1; c < cols; c++) {
    const x = c * tileW;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, h);
    bCtx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    const y = r * tileH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

