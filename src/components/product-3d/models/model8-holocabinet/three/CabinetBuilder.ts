import * as THREE from 'three';
import { SCENE_SCALE } from '../data/productSpecifications';
import { getAccentHex } from '../../../themeAccent';
import {
  createBrushedMetalTexture,
  createFanMotionBlurMaterial,
  createLedStripTexture,
  createPixiatechLogoTexture,
} from './proceduralTextures';

export interface FanModuleRig {
  root: THREE.Group;
  mountBracketGroup: THREE.Group;
  motorGroup: THREE.Group;
  rotorGroup: THREE.Group;
  blurDiscMesh: THREE.Mesh;
  blurMaterial: THREE.ShaderMaterial;
  bladeMaterials: THREE.MeshStandardMaterial[];
  ledStripMaterials: THREE.MeshStandardMaterial[];
  baseLocalPosition: THREE.Vector3;
}

export interface CabinetRig {
  root: THREE.Group;
  baseGroup: THREE.Group;
  frameGroup: THREE.Group;
  frontBezelGroup: THREE.Group;
  internalsGroup: THREE.Group;
  fanModules: FanModuleRig[];
  hologramMountGroup: THREE.Group;
  isMatrixBox?: boolean;
  dispose: () => void;
}

export interface SharedCabinetResources {
  metalBumpMap: THREE.CanvasTexture;
  ledStripMap: THREE.CanvasTexture;
  pixiatechLogoMap: THREE.CanvasTexture;
  anodizedBlackMat: THREE.MeshStandardMaterial;
  brushedSteelMat: THREE.MeshStandardMaterial;
  chassisInnerMat: THREE.MeshStandardMaterial;
  amberAccentMat: THREE.MeshStandardMaterial;
  whiteRimLedMat: THREE.MeshStandardMaterial;
  copperCoilMat: THREE.MeshStandardMaterial;
  bezelTrimMat: THREE.MeshPhysicalMaterial;
  glassShieldMat: THREE.MeshPhysicalMaterial;
  pixiatechLogoMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function createRoundedRectShape(w: number, h: number, r: number, offsetY = 0): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw, hh);
  s.moveTo(-hw + rad, -hh + offsetY);
  s.lineTo(hw - rad, -hh + offsetY);
  s.quadraticCurveTo(hw, -hh + offsetY, hw, -hh + rad + offsetY);
  s.lineTo(hw, hh - rad + offsetY);
  s.quadraticCurveTo(hw, hh + offsetY, hw - rad, hh + offsetY);
  s.lineTo(-hw + rad, hh + offsetY);
  s.quadraticCurveTo(-hw, hh + offsetY, -hw, hh - rad + offsetY);
  s.lineTo(-hw, -hh + rad + offsetY);
  s.quadraticCurveTo(-hw, -hh + offsetY, -hw + rad, -hh + offsetY);
  return s;
}

function createRoundedRectPath(w: number, h: number, r: number, offsetY = 0): THREE.Path {
  const p = new THREE.Path();
  const hw = w / 2;
  const hh = h / 2;
  const rad = Math.min(r, hw, hh);
  p.moveTo(-hw + rad, -hh + offsetY);
  p.lineTo(hw - rad, -hh + offsetY);
  p.quadraticCurveTo(hw, -hh + offsetY, hw, -hh + rad + offsetY);
  p.lineTo(hw, hh - rad + offsetY);
  p.quadraticCurveTo(hw, hh + offsetY, hw - rad, hh + offsetY);
  p.lineTo(-hw + rad, hh + offsetY);
  p.quadraticCurveTo(-hw, hh + offsetY, -hw, hh - rad + offsetY);
  p.lineTo(-hw, -hh + rad + offsetY);
  p.quadraticCurveTo(-hw, -hh + offsetY, -hw + rad, -hh + offsetY);
  return p;
}

export function createSharedCabinetResources(
  isSoftwareGl: boolean,
  onAssetLoaded?: () => void
): SharedCabinetResources {
  const metalBumpMap = createBrushedMetalTexture(256);
  const ledStripMap = createLedStripTexture();
  const pixiatechLogoMap = createPixiatechLogoTexture(onAssetLoaded);

  const anodizedBlackMat = new THREE.MeshStandardMaterial({
    color: 0x16191e,
    roughness: 0.42,
    metalness: 0.78,
    bumpMap: metalBumpMap,
    bumpScale: 0.0015,
  });

  const brushedSteelMat = new THREE.MeshStandardMaterial({
    color: 0x8b929c,
    roughness: 0.28,
    metalness: 0.9,
    bumpMap: metalBumpMap,
    bumpScale: 0.0012,
  });

  const chassisInnerMat = new THREE.MeshStandardMaterial({
    color: 0x0c0e12,
    roughness: 0.68,
    metalness: 0.35,
  });

  const accentColorHex = getAccentHex('#FF9900');
  const amberAccentMat = new THREE.MeshStandardMaterial({
    color: accentColorHex,
    emissive: accentColorHex,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.5,
  });

  const whiteRimLedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 2.4,
    roughness: 0.12,
    metalness: 0.05,
    toneMapped: false,
  });

  const copperCoilMat = new THREE.MeshStandardMaterial({
    color: 0xb86f3d,
    roughness: 0.32,
    metalness: 0.88,
  });

  const bezelTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0x20252d,
    roughness: 0.22,
    metalness: 0.85,
    clearcoat: 0.5,
    clearcoatRoughness: 0.2,
  });

  const glassShieldMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    roughness: 0.05,
    metalness: 0.05,
    transparent: true,
    opacity: isSoftwareGl ? 0.07 : 0.09,
    transmission: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const pixiatechLogoMat = new THREE.MeshBasicMaterial({
    map: pixiatechLogoMap,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  return {
    metalBumpMap,
    ledStripMap,
    pixiatechLogoMap,
    anodizedBlackMat,
    brushedSteelMat,
    chassisInnerMat,
    amberAccentMat,
    whiteRimLedMat,
    copperCoilMat,
    bezelTrimMat,
    glassShieldMat,
    pixiatechLogoMat,
    dispose: () => {
      metalBumpMap.dispose();
      ledStripMap.dispose();
      pixiatechLogoMap.dispose();
      anodizedBlackMat.dispose();
      brushedSteelMat.dispose();
      chassisInnerMat.dispose();
      amberAccentMat.dispose();
      whiteRimLedMat.dispose();
      copperCoilMat.dispose();
      bezelTrimMat.dispose();
      glassShieldMat.dispose();
      pixiatechLogoMat.dispose();
    },
  };
}

export function buildFanModuleRig(
  resources: SharedCabinetResources,
  centerY: number,
  centerZ: number,
  fanRadiusOverride?: number,
  centerX = 0,
  barWidthOverride?: number
): FanModuleRig {
  const fanRadius = fanRadiusOverride ?? SCENE_SCALE.fanRadius;
  const root = new THREE.Group();
  root.position.set(centerX, centerY, centerZ);

  const localGeometries: THREE.BufferGeometry[] = [];
  const bladeMaterials: THREE.MeshStandardMaterial[] = [];
  const ledStripMaterials: THREE.MeshStandardMaterial[] = [];

  // 1. Mounting spider bracket
  const mountBracketGroup = new THREE.Group();
  const barW = barWidthOverride ?? SCENE_SCALE.cabinetWidth - 0.09;
  if (barW > 0.05) {
    const barGeo = new THREE.BoxGeometry(barW, 0.024, 0.018);
    localGeometries.push(barGeo);
    const horizontalBar = new THREE.Mesh(barGeo, resources.anodizedBlackMat);
    horizontalBar.position.set(0, 0, -0.048);
    mountBracketGroup.add(horizontalBar);
  }

  const vertStrutGeo = new THREE.BoxGeometry(0.024, 0.18, 0.016);
  localGeometries.push(vertStrutGeo);
  const vertStrut = new THREE.Mesh(vertStrutGeo, resources.chassisInnerMat);
  vertStrut.position.set(0, 0, -0.044);
  mountBracketGroup.add(vertStrut);
  root.add(mountBracketGroup);

  // 2. Central brushless motor housing
  const motorGroup = new THREE.Group();
  const hubScale = fanRadius / SCENE_SCALE.fanRadius;
  const motorCanGeo = new THREE.CylinderGeometry(0.044 * hubScale, 0.048 * hubScale, 0.042, 24);
  motorCanGeo.rotateX(Math.PI / 2);
  localGeometries.push(motorCanGeo);
  const motorCan = new THREE.Mesh(motorCanGeo, resources.anodizedBlackMat);
  motorCan.position.z = -0.018;
  motorGroup.add(motorCan);

  const statorGeo = new THREE.CylinderGeometry(0.038 * hubScale, 0.038 * hubScale, 0.012, 20);
  statorGeo.rotateX(Math.PI / 2);
  localGeometries.push(statorGeo);
  const stator = new THREE.Mesh(statorGeo, resources.copperCoilMat);
  stator.position.z = -0.002;
  motorGroup.add(stator);

  const collarGeo = new THREE.CylinderGeometry(0.05 * hubScale, 0.05 * hubScale, 0.009, 20);
  collarGeo.rotateX(Math.PI / 2);
  localGeometries.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, resources.brushedSteelMat);
  collar.position.z = -0.038;
  motorGroup.add(collar);
  root.add(motorGroup);

  // 3. Rotor hub & 4 precision LED blades
  const rotorGroup = new THREE.Group();
  rotorGroup.position.z = 0.012;

  const hubCapGeo = new THREE.CylinderGeometry(0.034 * hubScale, 0.042 * hubScale, 0.02, 24);
  hubCapGeo.rotateX(Math.PI / 2);
  localGeometries.push(hubCapGeo);

  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x1d222a,
    roughness: 0.26,
    metalness: 0.85,
    transparent: true,
    opacity: 1,
  });
  bladeMaterials.push(hubMat);
  const hubCap = new THREE.Mesh(hubCapGeo, hubMat);
  hubCap.position.z = 0.008;
  rotorGroup.add(hubCap);

  const noseGeo = new THREE.CylinderGeometry(0.012 * hubScale, 0.016 * hubScale, 0.008, 16);
  noseGeo.rotateX(Math.PI / 2);
  localGeometries.push(noseGeo);
  const nose = new THREE.Mesh(noseGeo, resources.brushedSteelMat);
  nose.position.z = 0.018;
  rotorGroup.add(nose);

  const hubRad = 0.032 * hubScale;
  const bladeLen = fanRadius - hubRad;
  const bladeBodyGeo = new THREE.BoxGeometry(bladeLen, 0.018 * hubScale, 0.005);
  const ledFaceGeo = new THREE.PlaneGeometry(bladeLen - 0.01, 0.012 * hubScale);
  const tipCapGeo = new THREE.BoxGeometry(0.01, 0.02 * hubScale, 0.007);
  localGeometries.push(bladeBodyGeo, ledFaceGeo, tipCapGeo);

  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x181c22,
    roughness: 0.38,
    metalness: 0.65,
    transparent: true,
    opacity: 1,
  });
  bladeMaterials.push(bladeMat);

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: resources.ledStripMap,
    emissive: new THREE.Color(0x0ea5e9),
    emissiveIntensity: 0.15,
    roughness: 0.25,
    metalness: 0.15,
    transparent: true,
    opacity: 1,
  });
  ledStripMaterials.push(ledMat);

  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;

    const blade = new THREE.Mesh(bladeBodyGeo, bladeMat);
    blade.position.set(hubRad + bladeLen / 2, 0, 0);
    arm.add(blade);

    const ledFace = new THREE.Mesh(ledFaceGeo, ledMat);
    ledFace.position.set(hubRad + bladeLen / 2, 0, 0.0032);
    arm.add(ledFace);

    const tipCap = new THREE.Mesh(tipCapGeo, bladeMat);
    tipCap.position.set(fanRadius - 0.005, 0, 0);
    arm.add(tipCap);

    rotorGroup.add(arm);
  }
  root.add(rotorGroup);

  // 4. Persistence-of-vision motion blur disc
  const blurGeo = new THREE.CircleGeometry(fanRadius, 40);
  localGeometries.push(blurGeo);
  const blurMaterial = createFanMotionBlurMaterial();
  const blurDiscMesh = new THREE.Mesh(blurGeo, blurMaterial);
  blurDiscMesh.position.z = 0.016;
  blurDiscMesh.renderOrder = 4;
  blurDiscMesh.visible = false;
  root.add(blurDiscMesh);

  root.userData.localGeometries = localGeometries;

  return {
    root,
    mountBracketGroup,
    motorGroup,
    rotorGroup,
    blurDiscMesh,
    blurMaterial,
    bladeMaterials,
    ledStripMaterials,
    baseLocalPosition: new THREE.Vector3(centerX, centerY, centerZ),
  };
}

/**
 * Builds the transparent rounded-corner SANNAN SN-1x3 Holographic Cabinet matching the reference model:
 * - Same sleek extruded rounded-corner enclosure aesthetic as the Grand Box
 * - Continuous controllable white perimeter LED strip around the front rim
 * - Front & rear transparent optical windows
 * - Solid lower front chin featuring the PIXIATECH brand logo
 * - Rounded plinth base with 4 precision casters/stabilizer feet
 * - 3 vertically stacked 615 x 615 mm fan modules on a slim central mast
 */
export function buildSannanCabinetRig(
  resources: SharedCabinetResources,
  isSoftwareGl: boolean
): CabinetRig {
  const root = new THREE.Group();
  const disposableGeometries: THREE.BufferGeometry[] = [];

  const W = SCENE_SCALE.cabinetWidth; // 0.73 m
  const H = SCENE_SCALE.cabinetHeight; // 1.796 m
  const D = SCENE_SCALE.cabinetDepth; // 0.17 m
  const cornerR = 0.088;
  const winW = 0.605;
  const winH = 1.44;
  const innerCornerR = 0.044;
  const winOffsetY = 0.052; // Shifts window up to create sleek lower chin for the PIXIATECH logo
  const baseH = SCENE_SCALE.baseHeight; // 0.042 m
  const footH = 0.024;
  const cabBottomY = footH + baseH;
  const cabCenterY = cabBottomY + H / 2;
  const winCenterY = cabCenterY + winOffsetY;

  // A. ROUNDED BASE STAND (~800 x 320 mm) WITH 4 PRECISION CASTERS / FEET
  const baseGroup = new THREE.Group();
  const wheelGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.014, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const forkGeo = new THREE.BoxGeometry(0.018, 0.016, 0.022);
  disposableGeometries.push(wheelGeo, forkGeo);

  for (const fx of [-0.33, 0.33]) {
    for (const fz of [-0.11, 0.11]) {
      const wheel = new THREE.Mesh(wheelGeo, resources.anodizedBlackMat);
      wheel.position.set(fx, 0.013, fz);
      baseGroup.add(wheel);

      const fork = new THREE.Mesh(forkGeo, resources.brushedSteelMat);
      fork.position.set(fx, 0.022, fz);
      baseGroup.add(fork);
    }
  }

  const plinthShape = createRoundedRectShape(SCENE_SCALE.baseWidth, SCENE_SCALE.baseDepth, 0.048);
  const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
    depth: baseH,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 14,
  });
  plinthGeo.rotateX(Math.PI / 2);
  disposableGeometries.push(plinthGeo);

  const plinth = new THREE.Mesh(plinthGeo, resources.anodizedBlackMat);
  plinth.position.set(0, footH + baseH, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  baseGroup.add(plinth);
  root.add(baseGroup);

  // B. ROUNDED-CORNER OUTER ENCLOSURE (Matching Grand Box rounded style!)
  const frameGroup = new THREE.Group();
  const outerShape = createRoundedRectShape(W, H, cornerR);
  outerShape.holes.push(createRoundedRectPath(winW, winH, innerCornerR, winOffsetY));

  const shellGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: D,
    bevelEnabled: true,
    bevelThickness: 0.009,
    bevelSize: 0.009,
    bevelSegments: 2,
    curveSegments: 18,
  });
  shellGeo.translate(0, 0, -D / 2);
  disposableGeometries.push(shellGeo);

  const shellMesh = new THREE.Mesh(shellGeo, resources.anodizedBlackMat);
  shellMesh.position.set(0, cabCenterY, 0);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  frameGroup.add(shellMesh);

  // Slim central vertical mounting mast inside the open window (leaves sides open & transparent)
  const mastGeo = new THREE.CylinderGeometry(0.011, 0.011, winH - 0.04, 12);
  disposableGeometries.push(mastGeo);
  const mast = new THREE.Mesh(mastGeo, resources.brushedSteelMat);
  mast.position.set(0, winCenterY, -0.036);
  frameGroup.add(mast);

  // Rear Transparent Rounded Optical Window (NO opaque back wall!)
  const innerGlassShape = createRoundedRectShape(winW, winH, innerCornerR);
  const rearGlassGeo = new THREE.ShapeGeometry(innerGlassShape, 16);
  disposableGeometries.push(rearGlassGeo);
  const rearGlassMesh = new THREE.Mesh(rearGlassGeo, resources.glassShieldMat);
  rearGlassMesh.position.set(0, winCenterY, -D / 2 + 0.008);
  rearGlassMesh.renderOrder = 3;
  frameGroup.add(rearGlassMesh);

  // PIXIATECH Brand Logo centered horizontally & vertically in the solid black bottom chin (never touching white LED rim)
  const logoGeo = new THREE.PlaneGeometry(0.30, 0.075);
  disposableGeometries.push(logoGeo);
  const logoMesh = new THREE.Mesh(logoGeo, resources.pixiatechLogoMat);
  logoMesh.position.set(0, cabBottomY + 0.123, D / 2 + 0.012);
  logoMesh.renderOrder = 6;
  frameGroup.add(logoMesh);
  root.add(frameGroup);

  // C. FRONT BEZEL WITH CONTROLLABLE WHITE PERIMETER LED RIM & TRANSPARENT WINDOW
  const frontBezelGroup = new THREE.Group();
  const frontZ = D / 2 + 0.011;

  // Continuous white LED contour strip around the entire rounded cabinet face (Green Arrow!)
  const rimOuter = createRoundedRectShape(W - 0.028, H - 0.028, cornerR - 0.012);
  rimOuter.holes.push(createRoundedRectPath(W - 0.048, H - 0.048, cornerR - 0.02));
  const rimLedGeo = new THREE.ShapeGeometry(rimOuter, 20);
  disposableGeometries.push(rimLedGeo);
  const rimLedMesh = new THREE.Mesh(rimLedGeo, resources.whiteRimLedMat);
  rimLedMesh.position.set(0, cabCenterY, frontZ + 0.001);
  frontBezelGroup.add(rimLedMesh);

  // Subtle inner metallic window lip trim
  const innerLipShape = createRoundedRectShape(winW + 0.016, winH + 0.016, innerCornerR + 0.006);
  innerLipShape.holes.push(createRoundedRectPath(winW, winH, innerCornerR));
  const innerLipGeo = new THREE.ShapeGeometry(innerLipShape, 16);
  disposableGeometries.push(innerLipGeo);
  const innerLipMesh = new THREE.Mesh(innerLipGeo, resources.bezelTrimMat);
  innerLipMesh.position.set(0, winCenterY, frontZ);
  frontBezelGroup.add(innerLipMesh);

  // Front Transparent Optical Glass Shield
  const frontGlassGeo = new THREE.ShapeGeometry(innerGlassShape, 16);
  disposableGeometries.push(frontGlassGeo);
  const frontGlassMesh = new THREE.Mesh(frontGlassGeo, resources.glassShieldMat);
  frontGlassMesh.position.set(0, winCenterY, frontZ - 0.002);
  frontGlassMesh.renderOrder = 10;
  frontBezelGroup.add(frontGlassMesh);
  root.add(frontBezelGroup);

  // D. COMPACT REAR PSU & SN-SYNC CONTROLLER (tucked behind bottom chin so center window stays transparent!)
  const internalsGroup = new THREE.Group();
  const rearZ = -D / 2 - 0.014;

  const psuHousingGeo = new THREE.BoxGeometry(0.24, 0.16, 0.032);
  disposableGeometries.push(psuHousingGeo);
  const psuHousing = new THREE.Mesh(psuHousingGeo, resources.anodizedBlackMat);
  psuHousing.position.set(0, cabBottomY + 0.11, rearZ);
  internalsGroup.add(psuHousing);

  const finGeo = new THREE.BoxGeometry(0.18, 0.005, 0.012);
  disposableGeometries.push(finGeo);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(finGeo, resources.brushedSteelMat);
    fin.position.set(0, cabBottomY + 0.075 + i * 0.02, rearZ - 0.018);
    internalsGroup.add(fin);
  }

  const syncBoxGeo = new THREE.BoxGeometry(0.15, 0.075, 0.024);
  disposableGeometries.push(syncBoxGeo);
  const syncBox = new THREE.Mesh(syncBoxGeo, resources.bezelTrimMat);
  syncBox.position.set(0, cabBottomY + 0.24, rearZ + 0.004);
  internalsGroup.add(syncBox);

  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, cabBottomY + 0.06, rearZ - 0.01),
    new THREE.Vector3(0.08, 0.04, rearZ - 0.12),
    new THREE.Vector3(0.24, 0.008, -0.26),
    new THREE.Vector3(0.46, 0.008, -0.34),
  ]);
  const cableGeo = new THREE.TubeGeometry(cableCurve, 20, 0.006, 8, false);
  disposableGeometries.push(cableGeo);
  const cableMesh = new THREE.Mesh(cableGeo, resources.chassisInnerMat);
  internalsGroup.add(cableMesh);
  root.add(internalsGroup);

  // E. THREE STACKED HOLOGRAPHIC FAN MODULES INSIDE THE ROUNDED TRANSPARENT WINDOW
  const fanModules: FanModuleRig[] = [];
  const spacing = 0.435;
  const fanZ = 0.012;
  const fanRadius = 0.285;
  const fanOffsetsY = [winCenterY + spacing, winCenterY, winCenterY - spacing];

  for (const fy of fanOffsetsY) {
    const rig = buildFanModuleRig(resources, fy, fanZ, fanRadius, 0, 0);
    fanModules.push(rig);
    root.add(rig.root);
  }

  // F. HOLOGRAM MOUNT ALWAYS POSITIONED OUT IN FRONT OF THE FRONT BEZEL
  const hologramMountGroup = new THREE.Group();
  hologramMountGroup.position.set(0, winCenterY, frontZ + 0.22);
  root.add(hologramMountGroup);

  void isSoftwareGl;

  return {
    root,
    baseGroup,
    frameGroup,
    frontBezelGroup,
    internalsGroup,
    fanModules,
    hologramMountGroup,
    dispose: () => {
      for (const g of disposableGeometries) g.dispose();
      for (const fan of fanModules) {
        const list = fan.root.userData.localGeometries as THREE.BufferGeometry[] | undefined;
        if (list) list.forEach((g) => g.dispose());
        fan.bladeMaterials.forEach((m) => m.dispose());
        fan.ledStripMaterials.forEach((m) => m.dispose());
        fan.blurMaterial.dispose();
      }
    },
  };
}

/**
 * Builds the UNIFIED GRAND OPEN MATRIX BOX matching the user's reference photo:
 * - Single wide rounded-corner outer enclosure (NO separate vertical cabinets!)
 * - Crisp controllable white perimeter LED outline strip on the front lip
 * - Transparent open window front & back
 * - 6 columns x 3 rows = 18 interlocking holographic fan rotors on slim vertical steel masts
 */
export function buildMultiFanMatrixBoxRig(
  resources: SharedCabinetResources,
  isSoftwareGl: boolean
): CabinetRig {
  const root = new THREE.Group();
  const disposableGeometries: THREE.BufferGeometry[] = [];

  const W = SCENE_SCALE.matrixWidth; // 3.16 m
  const H = SCENE_SCALE.matrixHeight; // 1.72 m
  const D = SCENE_SCALE.matrixDepth; // 0.24 m
  const baseH = 0.036;
  const wallT = 0.09;
  const cornerR = 0.16;
  const cabCenterY = baseH + H / 2;

  // A. Low-profile structural floor runner flush at y = 0
  const baseGroup = new THREE.Group();
  const runnerGeo = new THREE.BoxGeometry(W - 0.34, baseH, 0.34);
  disposableGeometries.push(runnerGeo);
  const runner = new THREE.Mesh(runnerGeo, resources.anodizedBlackMat);
  runner.position.set(0, baseH / 2, 0);
  runner.castShadow = true;
  runner.receiveShadow = true;
  baseGroup.add(runner);
  root.add(baseGroup);

  // B. Single Rounded-Rectangle Open Enclosure (Extruded hollow frame)
  const frameGroup = new THREE.Group();
  const outerShape = createRoundedRectShape(W, H, cornerR);
  outerShape.holes.push(createRoundedRectPath(W - wallT * 2, H - wallT * 2, cornerR - 0.04));

  const shellGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: D,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 18,
  });
  shellGeo.translate(0, 0, -D / 2);
  disposableGeometries.push(shellGeo);

  const shellMesh = new THREE.Mesh(shellGeo, resources.anodizedBlackMat);
  shellMesh.position.set(0, cabCenterY, 0);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  frameGroup.add(shellMesh);

  // Vertical steel mounting masts inside the unified window (6 columns)
  const cols = 6;
  const rows = 3;
  const pitchX = 0.47;
  const pitchY = 0.44;
  const startX = -((cols - 1) * pitchX) / 2;
  const mastGeo = new THREE.CylinderGeometry(0.012, 0.012, H - wallT * 1.8, 10);
  disposableGeometries.push(mastGeo);

  for (let c = 0; c < cols; c++) {
    const mx = startX + c * pitchX;
    const mast = new THREE.Mesh(mastGeo, resources.brushedSteelMat);
    mast.position.set(mx, cabCenterY, -0.04);
    frameGroup.add(mast);
  }

  // Rear transparent acrylic window
  const innerGlassShape = createRoundedRectShape(W - wallT * 2, H - wallT * 2, cornerR - 0.04);
  const rearGlassGeo = new THREE.ShapeGeometry(innerGlassShape, 16);
  disposableGeometries.push(rearGlassGeo);
  const rearGlass = new THREE.Mesh(rearGlassGeo, resources.glassShieldMat);
  rearGlass.position.set(0, cabCenterY, -D / 2 + 0.008);
  rearGlass.renderOrder = 3;
  frameGroup.add(rearGlass);

  // Centered PIXIATECH badge sized cleanly inside the 62.5mm lower frame rail above the white LED strip
  const logoGeo = new THREE.PlaneGeometry(0.176, 0.044);
  disposableGeometries.push(logoGeo);
  const logoMesh = new THREE.Mesh(logoGeo, resources.pixiatechLogoMat);
  logoMesh.position.set(0, baseH + 0.059, D / 2 + 0.014);
  logoMesh.renderOrder = 6;
  frameGroup.add(logoMesh);
  root.add(frameGroup);

  // C. Front Optical Bezel with controllable white perimeter LED halo line + Front Transparent Window
  const frontBezelGroup = new THREE.Group();
  const frontZ = D / 2 + 0.014;

  const rimOuter = createRoundedRectShape(W - 0.025, H - 0.025, cornerR - 0.01);
  rimOuter.holes.push(createRoundedRectPath(W - 0.055, H - 0.055, cornerR - 0.025));
  const rimLedGeo = new THREE.ShapeGeometry(rimOuter, 20);
  disposableGeometries.push(rimLedGeo);
  const rimLedMesh = new THREE.Mesh(rimLedGeo, resources.whiteRimLedMat);
  rimLedMesh.position.set(0, cabCenterY, frontZ);
  frontBezelGroup.add(rimLedMesh);

  const frontGlassGeo = new THREE.ShapeGeometry(innerGlassShape, 16);
  disposableGeometries.push(frontGlassGeo);
  const frontGlass = new THREE.Mesh(frontGlassGeo, resources.glassShieldMat);
  frontGlass.position.set(0, cabCenterY, frontZ - 0.004);
  frontGlass.renderOrder = 10;
  frontBezelGroup.add(frontGlass);
  root.add(frontBezelGroup);

  // D. Rear Multi-Sync Controller & Power Rail
  const internalsGroup = new THREE.Group();
  const rearZ = -D / 2 - 0.016;

  const busBarGeo = new THREE.BoxGeometry(W - 0.45, 0.036, 0.026);
  disposableGeometries.push(busBarGeo);
  const busBar = new THREE.Mesh(busBarGeo, resources.anodizedBlackMat);
  busBar.position.set(0, baseH + 0.24, rearZ);
  internalsGroup.add(busBar);

  const syncCtrlGeo = new THREE.BoxGeometry(0.28, 0.14, 0.042);
  disposableGeometries.push(syncCtrlGeo);
  const syncCtrl = new THREE.Mesh(syncCtrlGeo, resources.bezelTrimMat);
  syncCtrl.position.set(0, baseH + 0.26, rearZ - 0.015);
  internalsGroup.add(syncCtrl);
  root.add(internalsGroup);

  // E. 6 x 3 = 18 Interlocking Holographic Fan Rotors inside the unified open box
  const fanModules: FanModuleRig[] = [];
  const fanZ = 0.016;
  const fanRadius = 0.265;

  for (let r = 0; r < rows; r++) {
    const ry = cabCenterY + (1 - r) * pitchY;
    for (let c = 0; c < cols; c++) {
      const rx = startX + c * pitchX;
      const rig = buildFanModuleRig(resources, ry, fanZ, fanRadius, rx, 0);
      fanModules.push(rig);
      root.add(rig.root);
    }
  }

  // F. Hologram mount ALWAYS IN FRONT of the front bezel
  const hologramMountGroup = new THREE.Group();
  hologramMountGroup.position.set(0, cabCenterY, frontZ + 0.22);
  root.add(hologramMountGroup);

  void isSoftwareGl;

  return {
    root,
    baseGroup,
    frameGroup,
    frontBezelGroup,
    internalsGroup,
    fanModules,
    hologramMountGroup,
    isMatrixBox: true,
    dispose: () => {
      for (const g of disposableGeometries) g.dispose();
      for (const fan of fanModules) {
        const list = fan.root.userData.localGeometries as THREE.BufferGeometry[] | undefined;
        if (list) list.forEach((g) => g.dispose());
        fan.bladeMaterials.forEach((m) => m.dispose());
        fan.ledStripMaterials.forEach((m) => m.dispose());
        fan.blurMaterial.dispose();
      }
    },
  };
}
