import * as THREE from 'three';
import {
  InstallPoseId,
  LayerId,
  LightboxFormatSpec,
  VisualPresetId,
} from '../config/lightboxConfig';
import {
  createBrushedAluminumBumpMap,
  createControllerFaceplateTexture,
  createControllerLabelTexture,
  createLedBarPcbTexture,
  createPerforatedRailMap,
  createWallPanelTextures,
} from './proceduralTextures';

export interface SegLightboxBuildOptions {
  format: LightboxFormatSpec;
  pose: InstallPoseId;
  showFeet: boolean;
  showShelf: boolean;
  showCad: boolean;
  segTexture: THREE.Texture;
  segTextureSecondary?: THREE.Texture;
  controllerStickerTex?: THREE.Texture;
}

export interface SegLightboxAssembly {
  root: THREE.Group;
  updateState: (params: {
    explodeFactor: number;
    dt: number;
    timeSec: number;
    animateRgb: boolean;
    visualPreset: VisualPresetId;
    activeLayer: LayerId | null;
    selectedZone: string | null;
    showFeet: boolean;
    showShelf: boolean;
    showCad: boolean;
  }) => boolean;
  dispose: () => void;
}

const _color = new THREE.Color();

function createLedGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.28)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function buildSegLightbox(options: SegLightboxBuildOptions): SegLightboxAssembly {
  const { format, pose, segTexture, segTextureSecondary, controllerStickerTex } = options;
  const root = new THREE.Group();
  root.name = 'seg-lightbox-root';

  const unitWidth = 1.0; // 1000mm per unit
  const height = format.heightMm / 1000; // 2.0m or 2.5m
  const depth = format.depthMm / 1000; // 0.08m
  const railThickness = 0.042;
  const unitCount = format.unitCount;
  const totalWidth = unitWidth * unitCount;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Shared procedural maps & materials
  const aluminumBump = track(createBrushedAluminumBumpMap());
  const perforatedMap = track(createPerforatedRailMap());
  const controllerLabelTex = track(createControllerLabelTexture());
  const controllerFaceplateTex = track(createControllerFaceplateTexture());
  const ledPcbTex = track(createLedBarPcbTexture());
  const wallTextures = createWallPanelTextures();
  track(wallTextures.map);
  track(wallTextures.bumpMap);

  const matAluminum = track(
    new THREE.MeshStandardMaterial({
      color: 0xd8dde5,
      metalness: 0.85,
      roughness: 0.27,
      bumpMap: aluminumBump,
      bumpScale: 0.002,
    })
  );

  const matChannelDark = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b202a,
      metalness: 0.55,
      roughness: 0.65,
    })
  );

  const matSteelPin = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.94,
      roughness: 0.16,
    })
  );

  const matPerforatedAluminum = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: perforatedMap,
      metalness: 0.78,
      roughness: 0.3,
    })
  );

  const matJoinerSteel = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4252,
      metalness: 0.75,
      roughness: 0.38,
    })
  );

  const matRubberBlack = track(
    new THREE.MeshStandardMaterial({
      color: 0x16181d,
      metalness: 0.08,
      roughness: 0.82,
    })
  );

  const matBlueTfCard = track(
    new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.1,
    })
  );

  const matRedWire = track(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      roughness: 0.55,
      metalness: 0.1,
    })
  );

  const matWhiteWire = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.55,
      metalness: 0.1,
    })
  );

  const matSegFrontLeft = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: segTexture,
      toneMapped: false,
      fog: false,
      side: THREE.DoubleSide,
    })
  );

  const matSegFrontRight = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: segTextureSecondary ?? segTexture,
      toneMapped: false,
      fog: false,
      side: THREE.DoubleSide,
    })
  );

  const matWalkableGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    })
  );

  const matSiliconeEdge = track(
    new THREE.MeshStandardMaterial({
      color: 0xe5e7eb,
      roughness: 0.7,
      metalness: 0.05,
    })
  );

  const matDiffuserRear = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4f5f7,
      emissive: 0x1f2937,
      emissiveIntensity: 0.22,
      roughness: 0.52,
      metalness: 0.0,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    })
  );

  const ledGlowTex = track(createLedGlowTexture());

  const matLedBar = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ledPcbTex,
      metalness: 0.32,
      roughness: 0.42,
    })
  );

  const matLedDiode = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    })
  );

  const matLedHalo = track(
    new THREE.MeshBasicMaterial({
      map: ledGlowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
  );

  const matShelf = track(
    new THREE.MeshStandardMaterial({
      color: 0xf3f4f6,
      metalness: 0.15,
      roughness: 0.34,
    })
  );

  const matCtrlTop = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: controllerStickerTex ?? controllerLabelTex,
      toneMapped: false,
    })
  );

  const matCtrlFaceplate = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: controllerFaceplateTex,
      metalness: 0.72,
      roughness: 0.28,
    })
  );

  const matRedButton = track(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.12,
    })
  );

  const matGoldJack = track(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      metalness: 0.92,
      roughness: 0.18,
    })
  );

  const matStatusLed = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    })
  );

  const matWallPanel = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTextures.map,
      bumpMap: wallTextures.bumpMap,
      bumpScale: 0.006,
      roughness: 0.82,
      metalness: 0.14,
    })
  );

  const matWallTrim = track(
    new THREE.MeshStandardMaterial({
      color: 0x11141a,
      roughness: 0.45,
      metalness: 0.55,
    })
  );

  const matCadLine = track(
    new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
    })
  );

  const cadGroup = new THREE.Group();
  cadGroup.visible = options.showCad;
  root.add(cadGroup);

  const extraCadLines: THREE.LineSegments[] = [];

  const addCadEdges = (mesh: THREE.Mesh, targetParent: THREE.Object3D) => {
    const edges = track(new THREE.EdgesGeometry(mesh.geometry, 24));
    const lines = new THREE.LineSegments(edges, matCadLine);
    lines.position.copy(mesh.position);
    lines.rotation.copy(mesh.rotation);
    lines.scale.copy(mesh.scale);
    lines.visible = options.showCad;
    lines.userData.isCadOverlay = true;
    targetParent.add(lines);
    return lines;
  };

  // Architectural Tiled Wall (MURAL mode - Capture 4)
  if (pose === 'wall') {
    const wallGroup = new THREE.Group();
    const wallW = totalWidth + 1.55;
    const wallH = height + 0.65;
    const wallDepth = 0.09;
    const wallZ = -depth * 0.5 - wallDepth * 0.5 - 0.024;

    const wallGeo = track(new THREE.BoxGeometry(wallW, wallH, wallDepth));
    const wallMesh = new THREE.Mesh(wallGeo, matWallPanel);
    wallMesh.position.set(0, wallH * 0.5, wallZ);
    wallMesh.receiveShadow = true;
    wallMesh.castShadow = true;
    wallGroup.add(wallMesh);
    extraCadLines.push(addCadEdges(wallMesh, wallGroup));

    const trimGeo = track(new THREE.BoxGeometry(wallW + 0.02, 0.036, wallDepth + 0.018));
    const topTrim = new THREE.Mesh(trimGeo, matWallTrim);
    topTrim.position.set(0, wallH - 0.018, wallZ + 0.004);
    const botPlinthGeo = track(new THREE.BoxGeometry(wallW + 0.02, 0.078, wallDepth + 0.024));
    const botPlinth = new THREE.Mesh(botPlinthGeo, matWallTrim);
    botPlinth.position.set(0, 0.039, wallZ + 0.006);
    wallGroup.add(topTrim, botPlinth);

    root.add(wallGroup);
  }

  // Architectural Ceiling Cables & Downlight (PLAFOND / SKY Dynamic Panel)
  let ceilingDownlight: THREE.PointLight | null = null;
  if (pose === 'ceiling') {
    const ceilingHeightY = 1.92;
    const cableTopY = 2.78;
    const skyCableGeo = track(
      new THREE.CylinderGeometry(0.0024, 0.0024, cableTopY - ceilingHeightY, 8)
    );
    const rosetteGeo = track(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 16));
    for (let u = 0; u < unitCount; u++) {
      const ux = unitCount === 1 ? 0 : u === 0 ? -unitWidth * 0.5 : unitWidth * 0.5;
      [-unitWidth * 0.42, unitWidth * 0.42].forEach((cx) => {
        [-height * 0.42, height * 0.42].forEach((cz) => {
          const cable = new THREE.Mesh(skyCableGeo, matJoinerSteel);
          cable.position.set(ux + cx, (ceilingHeightY + cableTopY) * 0.5, cz);
          const rosette = new THREE.Mesh(rosetteGeo, matAluminum);
          rosette.position.set(ux + cx, ceilingHeightY + depth * 0.5 + 0.006, cz);
          root.add(cable, rosette);
        });
      });
    }
    ceilingDownlight = new THREE.PointLight(0xf59e0b, 3.8, 5.5, 1.3);
    ceilingDownlight.position.set(0, ceilingHeightY - 0.25, 0);
    root.add(ceilingDownlight);
  }

  // Walkable Tempered-Glass Aluminum Perimeter Ramp (SOL mode)
  if (pose === 'floor') {
    const rampH = depth + 0.004;
    const rampW = 0.085;
    const rampZLen = height;
    const rampXLen = totalWidth + rampW * 1.84;
    const sideRampGeo = track(new THREE.BoxGeometry(rampW, 0.018, rampZLen));
    const endRampGeo = track(new THREE.BoxGeometry(rampXLen, 0.018, rampW));
    const rampSlopeAngle = 0.24;

    const rLeft = new THREE.Mesh(sideRampGeo, matAluminum);
    rLeft.position.set(-totalWidth * 0.5 - rampW * 0.46, rampH * 0.24, 0);
    rLeft.rotation.z = rampSlopeAngle;

    const rRight = new THREE.Mesh(sideRampGeo, matAluminum);
    rRight.position.set(totalWidth * 0.5 + rampW * 0.46, rampH * 0.24, 0);
    rRight.rotation.z = -rampSlopeAngle;

    const rFront = new THREE.Mesh(endRampGeo, matAluminum);
    rFront.position.set(0, rampH * 0.24, height * 0.5 + rampW * 0.46);
    rFront.rotation.x = rampSlopeAngle;

    const rBack = new THREE.Mesh(endRampGeo, matAluminum);
    rBack.position.set(0, rampH * 0.24, -height * 0.5 - rampW * 0.46);
    rBack.rotation.x = -rampSlopeAngle;

    root.add(rLeft, rRight, rFront, rBack);
  }

  interface LedSubPanel {
    panelIndex: number; // 0 (top) .. 4 (bottom)
    zoneKey: string;
    group: THREE.Group;
    ledInstanced: THREE.InstancedMesh;
    ledHaloInstanced: THREE.InstancedMesh;
    barCount: number;
    diodesPerBar: number;
    currentSlide: number;
    wasUnpowered: boolean;
    cadLines: THREE.LineSegments[];
  }

  interface UnitAnimationParts {
    unitIndex: number;
    offsetX: number;
    unitGroup: THREE.Group;
    spatialGroup: THREE.Group;
    chassisGroup: THREE.Group;
    frontPanelGroup: THREE.Group;
    rearDiffuserGroup: THREE.Group;
    ledPanels: LedSubPanel[];
    cavityLightUpper: THREE.PointLight;
    cavityLightLower: THREE.PointLight;
    topRailGroup: THREE.Group;
    leftUpperRail: THREE.Group;
    leftLowerRail: THREE.Group;
    rightUpperRail: THREE.Group;
    rightLowerRail: THREE.Group;
    shelfGroup: THREE.Group;
    feetGroup: THREE.Group;
    suspensionGroup: THREE.Group;
    wallMountGroup: THREE.Group;
    cadLines: THREE.LineSegments[];
  }

  const units: UnitAnimationParts[] = [];
  const getBaseElevation = (feetVisible: boolean): number => {
    if (pose === 'ceiling') return 0;
    if (pose === 'floor') return 0;
    if (pose === 'wall') return 0.24;
    if (pose === 'suspended') return 0.14;
    return feetVisible ? 0.028 : 0.002;
  };
  const initialElevation = getBaseElevation(options.showFeet);

  // Strict 1:1 zone mapping: Z1->0, Z2->1, Z3->2, Z4->3, while 5th panel (4) stays fixed inside frame
  const zoneForPanel = (unitIdx: number, panelIdx: number): string => {
    const base = unitIdx === 0 ? 0 : 4;
    if (panelIdx === 0) return `Z${base + 1}`;
    if (panelIdx === 1) return `Z${base + 2}`;
    if (panelIdx === 2) return `Z${base + 3}`;
    if (panelIdx === 3) return `Z${base + 4}`;
    return `FIXED_${unitIdx}_${panelIdx}`;
  };

  for (let u = 0; u < unitCount; u++) {
    const offsetX = unitCount === 1 ? 0 : u === 0 ? -unitWidth / 2 : unitWidth / 2;
    const unitGroup = new THREE.Group();
    unitGroup.position.set(offsetX, initialElevation, 0);
    root.add(unitGroup);

    const spatialGroup = new THREE.Group();
    if (pose === 'ceiling') {
      spatialGroup.rotation.x = Math.PI / 2;
      spatialGroup.position.set(0, 1.92, -height * 0.5);
    } else if (pose === 'floor') {
      spatialGroup.rotation.x = -Math.PI / 2;
      spatialGroup.position.set(0, depth * 0.5 + 0.004, height * 0.5);
    }
    unitGroup.add(spatialGroup);

    const chassisGroup = new THREE.Group();
    spatialGroup.add(chassisGroup);

    const cadLines: THREE.LineSegments[] = [];

    // 1. Frame Bottom Rail + Recessed SEG Shadow Channel
    const bottomGeo = track(new THREE.BoxGeometry(unitWidth, railThickness, depth));
    const bottomMesh = new THREE.Mesh(bottomGeo, matAluminum);
    bottomMesh.position.set(0, railThickness / 2, 0);
    bottomMesh.castShadow = true;
    bottomMesh.receiveShadow = true;
    chassisGroup.add(bottomMesh);
    cadLines.push(addCadEdges(bottomMesh, chassisGroup));

    const innerGrooveH = track(new THREE.BoxGeometry(unitWidth - railThickness * 1.4, 0.006, depth * 0.72));
    const botGroove = new THREE.Mesh(innerGrooveH, matChannelDark);
    botGroove.position.set(0, railThickness + 0.002, 0);
    chassisGroup.add(botGroove);

    // 2. Top Rail Group (stays locked to structural frame, subtle split only for Image-1 dowel visibility)
    const topRailGroup = new THREE.Group();
    const topMesh = new THREE.Mesh(bottomGeo, matAluminum);
    topMesh.position.set(0, height - railThickness / 2, 0);
    topMesh.castShadow = true;
    topRailGroup.add(topMesh);
    const topGroove = new THREE.Mesh(innerGrooveH, matChannelDark);
    topGroove.position.set(0, height - railThickness - 0.002, 0);
    topRailGroup.add(topGroove);
    cadLines.push(addCadEdges(topMesh, topRailGroup));
    chassisGroup.add(topRailGroup);

    // 3. Left & Right Vertical Rails with Image-1 Dual Steel Dowel Pins at Mid-Height Split
    const sideHalfH = (height - railThickness * 2) * 0.5;
    const sideGeo = track(new THREE.BoxGeometry(railThickness, sideHalfH, depth));
    const grooveVGeo = track(new THREE.BoxGeometry(0.006, sideHalfH, depth * 0.72));
    const dowelPinGeo = track(new THREE.CylinderGeometry(0.0046, 0.0046, 0.075, 12));

    const makeSideRailHalf = (xPos: number, yPos: number, isLower: boolean, isLeft: boolean) => {
      const grp = new THREE.Group();
      const railMats = [
        matPerforatedAluminum,
        matPerforatedAluminum,
        matAluminum,
        matAluminum,
        matAluminum,
        matAluminum,
      ];
      const mesh = new THREE.Mesh(sideGeo, railMats);
      mesh.position.set(xPos, yPos, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      grp.add(mesh);

      // Inner SEG channel shadow strip
      const groove = new THREE.Mesh(grooveVGeo, matChannelDark);
      groove.position.set(xPos + (isLeft ? railThickness * 0.52 : -railThickness * 0.52), yPos, 0);
      grp.add(groove);

      // Image 1: Two parallel cylindrical stainless-steel alignment pins sticking up at mid-height
      if (isLower) {
        [-0.014, 0.014].forEach((pz) => {
          const pin = new THREE.Mesh(dowelPinGeo, matSteelPin);
          pin.position.set(xPos, yPos + sideHalfH * 0.5 + 0.028, pz);
          grp.add(pin);
        });
      }

      cadLines.push(addCadEdges(mesh, grp));
      chassisGroup.add(grp);
      return grp;
    };

    const leftX = -unitWidth / 2 + railThickness / 2;
    const rightX = unitWidth / 2 - railThickness / 2;
    const lowerY = railThickness + sideHalfH * 0.5;
    const upperY = railThickness + sideHalfH * 1.5;

    const leftLowerRail = makeSideRailHalf(leftX, lowerY, true, true);
    const leftUpperRail = makeSideRailHalf(leftX, upperY, false, true);
    const rightLowerRail = makeSideRailHalf(rightX, lowerY, true, false);
    const rightUpperRail = makeSideRailHalf(rightX, upperY, false, false);

    // 4. Five Stacked Modular 5-Bar LED Panels (Image 1: SN-DG-2835-1709)
    // Moves straight FORWARD (+Z) on explode and per-zone click (Image 4)
    const innerW = unitWidth - railThickness * 2 - 0.014;
    const innerH = height - railThickness * 2 - 0.03;
    const panelCount = format.ledPanelCount; // 5 stacked panels top-to-bottom
    const barsPerPanel = format.ledBarsPerPanel; // 5 tightly spaced bars per panel
    const diodesPerBar = 14;
    const panelSlotH = innerH / panelCount;

    const barGeo = track(new THREE.BoxGeometry(innerW, 0.025, 0.008));
    const spineGeo = track(new THREE.BoxGeometry(0.028, panelSlotH * 0.9, 0.01));
    const wireGeo = track(new THREE.CylinderGeometry(0.0024, 0.0024, panelSlotH * 0.86, 6));
    const diodeGeo = track(new THREE.BoxGeometry(0.018, 0.012, 0.007));
    const haloGeo = track(new THREE.PlaneGeometry(0.064, 0.064));

    // Real dynamic LED cavity illumination casting colored light onto inner rails & exposed panels
    const cavityLightUpper = new THREE.PointLight(0xffaa44, 0.45, 2.4, 1.4);
    cavityLightUpper.position.set(0, height * 0.72, depth * 0.48);
    const cavityLightLower = new THREE.PointLight(0xffaa44, 0.45, 2.4, 1.4);
    cavityLightLower.position.set(0, height * 0.28, depth * 0.48);
    chassisGroup.add(cavityLightUpper, cavityLightLower);

    const ledPanels: LedSubPanel[] = [];
    const dummy = new THREE.Object3D();

    for (let p = 0; p < panelCount; p++) {
      const panelGroup = new THREE.Group();
      const panelTopY = height - railThickness - 0.015 - p * panelSlotH;
      const panelCenterY = panelTopY - panelSlotH * 0.5;

      const spineL = new THREE.Mesh(spineGeo, matAluminum);
      spineL.position.set(-innerW * 0.34, panelCenterY, -0.008);
      const spineR = new THREE.Mesh(spineGeo, matAluminum);
      spineR.position.set(innerW * 0.34, panelCenterY, -0.008);
      panelGroup.add(spineL, spineR);

      const wL1 = new THREE.Mesh(wireGeo, matWhiteWire);
      wL1.position.set(-innerW * 0.43, panelCenterY, 0.006);
      const wL2 = new THREE.Mesh(wireGeo, matRedWire);
      wL2.position.set(-innerW * 0.415, panelCenterY, 0.006);
      const wR1 = new THREE.Mesh(wireGeo, matWhiteWire);
      wR1.position.set(innerW * 0.43, panelCenterY, 0.006);
      const wR2 = new THREE.Mesh(wireGeo, matRedWire);
      wR2.position.set(innerW * 0.415, panelCenterY, 0.006);
      panelGroup.add(wL1, wL2, wR1, wR2);

      const totalDiodes = barsPerPanel * diodesPerBar;
      const ledInstanced = new THREE.InstancedMesh(diodeGeo, matLedDiode, totalDiodes);
      ledInstanced.frustumCulled = false;

      const ledHaloInstanced = new THREE.InstancedMesh(haloGeo, matLedHalo, totalDiodes);
      ledHaloInstanced.frustumCulled = false;

      let dIdx = 0;
      const barSpan = panelSlotH * 0.78;
      const barStartTop = panelCenterY + barSpan * 0.5;

      for (let b = 0; b < barsPerPanel; b++) {
        const barY = barStartTop - (barSpan * b) / (barsPerPanel - 1);
        const barMesh = new THREE.Mesh(barGeo, matLedBar);
        barMesh.position.set(0, barY, 0);
        panelGroup.add(barMesh);

        for (let c = 0; c < diodesPerBar; c++) {
          const dx = -innerW * 0.38 + (innerW * 0.76 * c) / (diodesPerBar - 1);
          dummy.position.set(dx, barY, 0.007);
          dummy.updateMatrix();
          ledInstanced.setMatrixAt(dIdx, dummy.matrix);
          ledInstanced.setColorAt(dIdx, _color.setHSL((p * 5 + b) / 25, 0.92, 0.72));

          dummy.position.set(dx, barY, 0.012);
          dummy.updateMatrix();
          ledHaloInstanced.setMatrixAt(dIdx, dummy.matrix);
          ledHaloInstanced.setColorAt(dIdx, _color.setHSL((p * 5 + b) / 25, 0.95, 0.56));
          dIdx++;
        }
      }
      ledInstanced.instanceMatrix.needsUpdate = true;
      if (ledInstanced.instanceColor) ledInstanced.instanceColor.needsUpdate = true;
      ledInstanced.computeBoundingSphere();

      ledHaloInstanced.instanceMatrix.needsUpdate = true;
      if (ledHaloInstanced.instanceColor) ledHaloInstanced.instanceColor.needsUpdate = true;
      ledHaloInstanced.computeBoundingSphere();

      panelGroup.add(ledInstanced, ledHaloInstanced);

      const panelCad = [addCadEdges(spineL, panelGroup), addCadEdges(spineR, panelGroup)];
      chassisGroup.add(panelGroup);

      ledPanels.push({
        panelIndex: p,
        zoneKey: zoneForPanel(u, p),
        group: panelGroup,
        ledInstanced,
        ledHaloInstanced,
        barCount: barsPerPanel,
        diodesPerBar,
        currentSlide: 0,
        wasUnpowered: false,
        cadLines: panelCad,
      });
    }

    // 5. Front SEG / Opal / Walkable Tempered-Glass Panel
    const frontPanelGroup = new THREE.Group();
    const frontW = unitWidth - 0.014;
    const frontH = height - 0.014;
    const frontGeo = track(new THREE.PlaneGeometry(frontW, frontH));
    const frontMat = u === 0 ? matSegFrontLeft : matSegFrontRight;
    const frontMesh = new THREE.Mesh(frontGeo, frontMat);
    frontMesh.position.set(0, height * 0.5, depth * 0.5 + 0.002);
    frontPanelGroup.add(frontMesh);
    if (pose === 'floor') {
      const glassOverlay = new THREE.Mesh(frontGeo, matWalkableGlass);
      glassOverlay.position.set(0, height * 0.5, depth * 0.5 + 0.005);
      frontPanelGroup.add(glassOverlay);
    }
    cadLines.push(addCadEdges(frontMesh, frontPanelGroup));

    const gasketHorizGeo = track(new THREE.BoxGeometry(frontW + 0.004, 0.007, 0.007));
    const gasketVertGeo = track(new THREE.BoxGeometry(0.007, frontH + 0.004, 0.007));
    const gTop = new THREE.Mesh(gasketHorizGeo, matSiliconeEdge);
    gTop.position.set(0, height - 0.007, depth * 0.5);
    const gBot = new THREE.Mesh(gasketHorizGeo, matSiliconeEdge);
    gBot.position.set(0, 0.007, depth * 0.5);
    const gLeft = new THREE.Mesh(gasketVertGeo, matSiliconeEdge);
    gLeft.position.set(-frontW * 0.5, height * 0.5, depth * 0.5);
    const gRight = new THREE.Mesh(gasketVertGeo, matSiliconeEdge);
    gRight.position.set(frontW * 0.5, height * 0.5, depth * 0.5);
    frontPanelGroup.add(gTop, gBot, gLeft, gRight);
    chassisGroup.add(frontPanelGroup);

    // 6. Rear Diffuser Sheet ("le panneau arrière sort à l'inverse -Z")
    const rearDiffuserGroup = new THREE.Group();
    const rearMesh = new THREE.Mesh(frontGeo, matDiffuserRear);
    rearMesh.position.set(0, height * 0.5, -depth * 0.5 - 0.002);
    rearDiffuserGroup.add(rearMesh);
    cadLines.push(addCadEdges(rearMesh, rearDiffuserGroup));
    chassisGroup.add(rearDiffuserGroup);

    // 7. Utility Display Shelf
    const shelfGroup = new THREE.Group();
    const shelfBoardGeo = track(new THREE.BoxGeometry(unitWidth * 0.94, 0.018, 0.24));
    const shelfBoard = new THREE.Mesh(shelfBoardGeo, matShelf);
    shelfBoard.position.set(0, height * 0.42, depth * 0.5 + 0.125);
    shelfBoard.castShadow = true;
    shelfBoard.receiveShadow = true;
    shelfGroup.add(shelfBoard);
    cadLines.push(addCadEdges(shelfBoard, shelfGroup));

    const bracketGeo = track(new THREE.BoxGeometry(0.018, 0.045, 0.14));
    const bL = new THREE.Mesh(bracketGeo, matAluminum);
    bL.position.set(-unitWidth * 0.36, height * 0.42 - 0.025, depth * 0.5 + 0.07);
    const bR = new THREE.Mesh(bracketGeo, matAluminum);
    bR.position.set(unitWidth * 0.36, height * 0.42 - 0.025, depth * 0.5 + 0.07);
    shelfGroup.add(bL, bR);
    shelfGroup.visible = options.showShelf;
    chassisGroup.add(shelfGroup);

    // 8. Pose Hardware: Flat Pivot Feet (Image 1 & Capture 2 — always grounded on floor)
    const feetGroup = new THREE.Group();
    const footGeo = track(new THREE.BoxGeometry(0.062, 0.01, 0.42));
    const padGeo = track(new THREE.BoxGeometry(0.064, 0.012, 0.036));
    const boltGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.016, 12));

    [-unitWidth * 0.28, unitWidth * 0.28].forEach((fx) => {
      const foot = new THREE.Mesh(footGeo, matAluminum);
      foot.position.set(fx, -0.015, 0);
      foot.castShadow = true;
      foot.receiveShadow = true;
      feetGroup.add(foot);
      cadLines.push(addCadEdges(foot, feetGroup));

      const padF = new THREE.Mesh(padGeo, matRubberBlack);
      padF.position.set(fx, -0.017, 0.195);
      const padB = new THREE.Mesh(padGeo, matRubberBlack);
      padB.position.set(fx, -0.017, -0.195);
      const bolt = new THREE.Mesh(boltGeo, matJoinerSteel);
      bolt.position.set(fx, -0.012, 0);
      feetGroup.add(padF, padB, bolt);
    });
    feetGroup.visible = pose === 'standing' && options.showFeet;
    unitGroup.add(feetGroup);

    // 9. Pose Hardware: Suspension Brackets & Cables (SUSPENDU)
    const suspensionGroup = new THREE.Group();
    const eyeRingGeo = track(new THREE.TorusGeometry(0.016, 0.004, 10, 20));
    const cableGeo = track(new THREE.CylinderGeometry(0.0022, 0.0022, 1.2, 8));
    [-unitWidth * 0.34, unitWidth * 0.34].forEach((sx) => {
      const ring = new THREE.Mesh(eyeRingGeo, matAluminum);
      ring.position.set(sx, height + 0.016, 0);
      const cable = new THREE.Mesh(cableGeo, matJoinerSteel);
      cable.position.set(sx, height + 0.62, 0);
      suspensionGroup.add(ring, cable);
    });
    suspensionGroup.visible = pose === 'suspended';
    chassisGroup.add(suspensionGroup);

    // 10. Pose Hardware: Wall Cleats (MURAL)
    const wallMountGroup = new THREE.Group();
    const cleatGeo = track(new THREE.BoxGeometry(0.06, 0.14, 0.018));
    [-unitWidth * 0.34, unitWidth * 0.34].forEach((wx) => {
      const cleatTop = new THREE.Mesh(cleatGeo, matJoinerSteel);
      cleatTop.position.set(wx, height - 0.18, -depth * 0.5 - 0.01);
      const cleatBot = new THREE.Mesh(cleatGeo, matJoinerSteel);
      cleatBot.position.set(wx, 0.18, -depth * 0.5 - 0.01);
      wallMountGroup.add(cleatTop, cleatBot);
    });
    wallMountGroup.visible = pose === 'wall';
    chassisGroup.add(wallMountGroup);

    units.push({
      unitIndex: u,
      offsetX,
      unitGroup,
      spatialGroup,
      chassisGroup,
      frontPanelGroup,
      rearDiffuserGroup,
      ledPanels,
      cavityLightUpper,
      cavityLightLower,
      topRailGroup,
      leftUpperRail,
      leftLowerRail,
      rightUpperRail,
      rightLowerRail,
      shelfGroup,
      feetGroup,
      suspensionGroup,
      wallMountGroup,
      cadLines,
    });
  }

  // Frame power entry grommet on the right-most unit (top surface in ceiling mode, side rail otherwise)
  const frameGrommetGeo = track(new THREE.CylinderGeometry(0.011, 0.012, 0.018, 12));
  if (pose !== 'ceiling') {
    frameGrommetGeo.rotateZ(Math.PI / 2);
  }
  const frameGrommet = new THREE.Mesh(frameGrommetGeo, matRubberBlack);
  const grommetLocalPos =
    pose === 'ceiling'
      ? new THREE.Vector3(totalWidth * 0.5 - 0.025, 1.92 + depth * 0.5 + 0.004, -0.02)
      : pose === 'floor'
        ? new THREE.Vector3(totalWidth * 0.5 + 0.004, 0.036, height * 0.34)
        : new THREE.Vector3(totalWidth * 0.5 + 0.004, initialElevation + 0.024, -0.006);
  frameGrommet.position.copy(grommetLocalPos);
  root.add(frameGrommet);

  // 11. Hyper-Detailed 5M-RGB / PXT-RGB-K1 Controller Enclosure (Top-mounted in PLAFOND mode, floor-mounted otherwise)
  const controllerGroup = new THREE.Group();
  const ctrlW = 0.136;
  const ctrlH = 0.056;
  const ctrlLen = 0.32;
  const ctrlX = pose === 'ceiling' ? totalWidth * 0.5 - 0.24 : totalWidth * 0.5 + 0.34;
  const ctrlY = pose === 'ceiling' ? 1.92 + depth * 0.5 + 0.002 + ctrlH * 0.5 : 0.029;
  const ctrlZ = pose === 'ceiling' ? height * 0.2 : pose === 'floor' ? height * 0.34 : 0.11;
  controllerGroup.position.set(ctrlX, ctrlY, ctrlZ);
  controllerGroup.rotation.y = pose === 'ceiling' ? -0.35 : -0.38;
  root.add(controllerGroup);

  const ctrlBodyGeo = track(new THREE.BoxGeometry(ctrlW, ctrlH, ctrlLen));
  const ctrlBodyMats = [
    matAluminum,
    matAluminum,
    matAluminum,      // Top aluminum chassis framing crisp recessed sticker
    matJoinerSteel,
    matCtrlFaceplate, // Front stamped aluminum plate ("LED  TF  MODE")
    matAluminum,
  ];
  const ctrlBody = new THREE.Mesh(ctrlBodyGeo, ctrlBodyMats);
  ctrlBody.castShadow = true;
  ctrlBody.receiveShadow = true;
  controllerGroup.add(ctrlBody);
  extraCadLines.push(addCadEdges(ctrlBody, controllerGroup));

  // Crisp landscape 5M-RGB PIXIATECH sticker oriented cleanly along controller length
  const stickerGeo = track(new THREE.PlaneGeometry(ctrlLen - 0.022, ctrlW - 0.018));
  stickerGeo.rotateX(-Math.PI / 2);
  stickerGeo.rotateY(Math.PI / 2);
  const stickerMesh = new THREE.Mesh(stickerGeo, matCtrlTop);
  stickerMesh.position.set(0, ctrlH * 0.5 + 0.0008, 0);
  controllerGroup.add(stickerMesh);

  // Extruded horizontal cooling fins/ribs along both side walls (Image 2)
  const finGeo = track(new THREE.BoxGeometry(0.004, 0.0045, ctrlLen - 0.008));
  [-0.016, -0.005, 0.006, 0.017].forEach((fy) => {
    const finL = new THREE.Mesh(finGeo, matChannelDark);
    finL.position.set(-ctrlW * 0.5 - 0.001, fy, 0);
    const finR = new THREE.Mesh(finGeo, matChannelDark);
    finR.position.set(ctrlW * 0.5 + 0.001, fy, 0);
    controllerGroup.add(finL, finR);
  });

  // Slotted aluminum mounting flanges at front & rear bottom (Image 2)
  const flangeGeo = track(new THREE.BoxGeometry(ctrlW + 0.036, 0.005, 0.042));
  const flangeF = new THREE.Mesh(flangeGeo, matAluminum);
  flangeF.position.set(0, -ctrlH * 0.5 + 0.0025, ctrlLen * 0.5 - 0.015);
  const flangeB = new THREE.Mesh(flangeGeo, matAluminum);
  flangeB.position.set(0, -ctrlH * 0.5 + 0.0025, -ctrlLen * 0.5 + 0.015);
  controllerGroup.add(flangeF, flangeB);

  // 4 silver corner Phillips screws on front faceplate (Image 2)
  const screwGeo = track(new THREE.CylinderGeometry(0.0038, 0.0038, 0.004, 10));
  screwGeo.rotateX(Math.PI / 2);
  [
    [-ctrlW * 0.44, ctrlH * 0.4],
    [ctrlW * 0.44, ctrlH * 0.4],
    [-ctrlW * 0.44, -ctrlH * 0.4],
    [ctrlW * 0.44, -ctrlH * 0.4],
  ].forEach(([sx, sy]) => {
    const scr = new THREE.Mesh(screwGeo, matSteelPin);
    scr.position.set(sx, sy, ctrlLen * 0.5 + 0.0015);
    controllerGroup.add(scr);
  });

  const faceZ = ctrlLen * 0.5;

  // Center: Waterproof threaded TF Card Port + Visible Blue MicroSD Card + Tethered Open Screw Cap (Image 2)
  const tfCollarGeo = track(new THREE.CylinderGeometry(0.016, 0.017, 0.022, 8));
  tfCollarGeo.rotateX(Math.PI / 2);
  const tfCollar = new THREE.Mesh(tfCollarGeo, matRubberBlack);
  tfCollar.position.set(0, -0.002, faceZ + 0.01);
  controllerGroup.add(tfCollar);

  const tfSlotGeo = track(new THREE.BoxGeometry(0.016, 0.004, 0.01));
  const tfCardMesh = new THREE.Mesh(tfSlotGeo, matBlueTfCard);
  tfCardMesh.position.set(0, -0.002, faceZ + 0.02);
  controllerGroup.add(tfCardMesh);

  // Dangling tethered waterproof cap to the lower-left (Image 2)
  const capGeo = track(new THREE.CylinderGeometry(0.014, 0.014, 0.01, 14));
  capGeo.rotateX(Math.PI * 0.35);
  const danglingCap = new THREE.Mesh(capGeo, matRubberBlack);
  danglingCap.position.set(-0.026, -0.02, faceZ + 0.028);
  controllerGroup.add(danglingCap);

  const tetherCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.01, -0.01, faceZ + 0.012),
    new THREE.Vector3(-0.022, -0.02, faceZ + 0.022),
  ]);
  const tetherGeo = track(new THREE.TubeGeometry(tetherCurve, 8, 0.0018, 6, false));
  controllerGroup.add(new THREE.Mesh(tetherGeo, matRubberBlack));

  // Left upper: Chrome bezel ring + glowing Indicator Light (Image 2)
  const ledBezelGeo = track(new THREE.CylinderGeometry(0.009, 0.009, 0.005, 16));
  ledBezelGeo.rotateX(Math.PI / 2);
  const ledBezel = new THREE.Mesh(ledBezelGeo, matSteelPin);
  ledBezel.position.set(-0.036, 0.008, faceZ + 0.0025);
  controllerGroup.add(ledBezel);

  const ledIndGeo = track(new THREE.CylinderGeometry(0.0055, 0.0055, 0.007, 16));
  ledIndGeo.rotateX(Math.PI / 2);
  const statusLed = new THREE.Mesh(ledIndGeo, matStatusLed);
  statusLed.position.set(-0.036, 0.008, faceZ + 0.004);
  controllerGroup.add(statusLed);

  // Left lower: Main/Backup Rocker Control Switch (Image 2)
  const switchGeo = track(new THREE.CylinderGeometry(0.0095, 0.0095, 0.008, 16));
  switchGeo.rotateX(Math.PI / 2);
  const mainSwitch = new THREE.Mesh(switchGeo, matRubberBlack);
  mainSwitch.position.set(-0.036, -0.013, faceZ + 0.004);
  controllerGroup.add(mainSwitch);

  // Right upper: Black collar + Red Program Switch Button (Image 2)
  const btnCollarGeo = track(new THREE.CylinderGeometry(0.0115, 0.0115, 0.006, 16));
  btnCollarGeo.rotateX(Math.PI / 2);
  const btnCollar = new THREE.Mesh(btnCollarGeo, matRubberBlack);
  btnCollar.position.set(0.036, 0.007, faceZ + 0.003);
  controllerGroup.add(btnCollar);

  const btnGeo = track(new THREE.CylinderGeometry(0.0082, 0.0082, 0.012, 16));
  btnGeo.rotateX(Math.PI / 2);
  const progBtn = new THREE.Mesh(btnGeo, matRedButton);
  progBtn.position.set(0.036, 0.007, faceZ + 0.007);
  controllerGroup.add(progBtn);

  // Right lower: Black bushing + Gold 8mm Signal Synchronization Jack (Image 2)
  const jackCollarGeo = track(new THREE.CylinderGeometry(0.0095, 0.0095, 0.006, 16));
  jackCollarGeo.rotateX(Math.PI / 2);
  const jackCollar = new THREE.Mesh(jackCollarGeo, matRubberBlack);
  jackCollar.position.set(0.036, -0.014, faceZ + 0.003);
  controllerGroup.add(jackCollar);

  const jackGeo = track(new THREE.CylinderGeometry(0.0072, 0.0072, 0.009, 16));
  jackGeo.rotateX(Math.PI / 2);
  const syncJack = new THREE.Mesh(jackGeo, matGoldJack);
  syncJack.position.set(0.036, -0.014, faceZ + 0.005);
  controllerGroup.add(syncJack);

  const jackHoleGeo = track(new THREE.CylinderGeometry(0.0034, 0.0034, 0.01, 12));
  jackHoleGeo.rotateX(Math.PI / 2);
  const jackHole = new THREE.Mesh(jackHoleGeo, matRubberBlack);
  jackHole.position.set(0.036, -0.014, faceZ + 0.0055);
  controllerGroup.add(jackHole);

  // Rear strain relief + Dynamic Power Cord (on top of ceiling fixture in PLAFOND mode, above floor otherwise)
  const rearGland = new THREE.Mesh(tfCollarGeo, matRubberBlack);
  rearGland.scale.set(0.7, 0.7, 0.8);
  rearGland.position.set(0, -0.004, -faceZ - 0.008);
  controllerGroup.add(rearGland);

  const powerCable = new THREE.Mesh(new THREE.BufferGeometry(), matRubberBlack);
  powerCable.castShadow = true;
  root.add(powerCable);

  let lastCableKey = '';
  const rebuildPowerCable = (elevVal: number, explodeVal: number) => {
    const key = `${elevVal.toFixed(3)}_${explodeVal.toFixed(3)}`;
    if (key === lastCableKey) return;
    lastCableKey = key;

    controllerGroup.updateMatrixWorld(true);
    const pGland = new THREE.Vector3(0, -0.004, -faceZ - 0.012);
    controllerGroup.localToWorld(pGland);
    const pExit = new THREE.Vector3(0, -0.014, -faceZ - 0.075);
    controllerGroup.localToWorld(pExit);

    if (pose === 'ceiling') {
      const topSurfaceY = 1.92 + depth * 0.5 + 0.004;
      pExit.y = Math.max(topSurfaceY + 0.005, pExit.y);
      const grommetX = totalWidth * 0.5 - 0.025;
      const grommetY = topSurfaceY;
      const grommetZ = -0.02;
      frameGrommet.position.set(grommetX, grommetY, grommetZ);

      const pEntry = new THREE.Vector3(grommetX, grommetY + 0.002, grommetZ);
      const pEntryLead = new THREE.Vector3(grommetX - 0.035, topSurfaceY + 0.012, grommetZ + 0.035);
      const pMid = new THREE.Vector3(
        (pExit.x + pEntryLead.x) * 0.52,
        Math.max(topSurfaceY + 0.008, (pExit.y + pEntryLead.y) * 0.5),
        (pExit.z + pEntryLead.z) * 0.5
      );
      const curve = new THREE.CatmullRomCurve3([pGland, pExit, pMid, pEntryLead, pEntry]);
      const nextGeo = new THREE.TubeGeometry(curve, 24, 0.0048, 8, false);
      powerCable.geometry.dispose();
      powerCable.geometry = nextGeo;
      return;
    }

    pExit.y = Math.max(0.009, pExit.y);

    const grommetY = pose === 'floor' ? 0.036 : elevVal + 0.024;
    const grommetZ =
      pose === 'floor'
        ? height * 0.34
        : (pose === 'wall' ? explodeVal * 0.44 : 0) - 0.006;

    frameGrommet.position.set(totalWidth * 0.5 + 0.004, grommetY, grommetZ);

    const pEntry = new THREE.Vector3(totalWidth * 0.5 + 0.006, grommetY, grommetZ);
    const pEntryLead = new THREE.Vector3(
      totalWidth * 0.5 + 0.085,
      Math.max(0.01, grommetY * 0.25),
      grommetZ + 0.02
    );

    const curve = new THREE.CatmullRomCurve3([
      pGland,
      pExit,
      new THREE.Vector3((pExit.x + pEntryLead.x) * 0.52, 0.009, (pExit.z + pEntryLead.z) * 0.48),
      pEntryLead,
      pEntry,
    ]);
    const nextGeo = new THREE.TubeGeometry(curve, 28, 0.0048, 8, false);
    powerCable.geometry.dispose();
    powerCable.geometry = nextGeo;
  };

  rebuildPowerCable(initialElevation, 0);

  const updateState: SegLightboxAssembly['updateState'] = ({
    explodeFactor,
    dt,
    timeSec,
    animateRgb,
    visualPreset,
    activeLayer,
    selectedZone,
    showFeet,
    showShelf,
    showCad,
  }) => {
    const e = Math.max(0, Math.min(1, explodeFactor));
    cadGroup.visible = showCad;
    extraCadLines.forEach((line) => {
      line.visible = showCad;
    });
    let isPanelAnimating = false;

    const t = animateRgb ? timeSec : 0.4;
    const baseHue =
      visualPreset === 'perfume'
        ? 0.068 + Math.sin(t * 1.4) * 0.024
        : visualPreset === 'amber_bottle'
          ? 0.075 + Math.sin(t * 1.1) * 0.015
          : visualPreset === 'azur_bottle'
            ? 0.545 + Math.sin(t * 1.2) * 0.02
            : 0.015;

    matStatusLed.color.setHSL(baseHue, 0.9, 0.6);
    matStatusLed.emissive.setHSL(baseHue, 0.9, 0.55);

    if (ceilingDownlight) {
      ceilingDownlight.color.setHSL(baseHue, 0.9, 0.62);
    }

    const frontBoost = activeLayer === '01' ? 1.12 : 1;
    matSegFrontLeft.color.setRGB(frontBoost, frontBoost, frontBoost);
    matSegFrontRight.color.setRGB(frontBoost, frontBoost, frontBoost);
    matAluminum.roughness = activeLayer === '03' ? 0.2 : 0.27;

    const elev = getBaseElevation(showFeet);

    if (pose === 'ceiling') {
      controllerGroup.position.set(ctrlX, ctrlY + e * 0.42, ctrlZ);
    } else {
      controllerGroup.position.set(ctrlX + e * 0.12, ctrlY, ctrlZ + e * 0.1);
    }
    rebuildPowerCable(elev, e);

    units.forEach((u) => {
      // Keep feet ALWAYS grounded on studio floor (never sinking below y=0!)
      u.unitGroup.position.y = elev;
      u.feetGroup.visible = pose === 'standing' && showFeet;
      u.feetGroup.position.set(0, 0, 0);

      // Frame structure stays in place! In MURAL mode, shift slightly forward only enough for rear diffuser clearance
      const wallForwardShift = pose === 'wall' ? e * 0.44 : 0;
      u.chassisGroup.position.set(0, 0, wallForwardShift);

      // Subtle mid-height vertical lift reveals Image-1 dual steel dowel pins without scattering frame
      const dowelSplit = e * 0.048;
      u.topRailGroup.position.set(0, dowelSplit, 0);
      u.leftUpperRail.position.set(0, dowelSplit, 0);
      u.rightUpperRail.position.set(0, dowelSplit, 0);
      u.leftLowerRail.position.set(0, 0, 0);
      u.rightLowerRail.position.set(0, 0, 0);

      // Rear diffuser panel explodes BACKWARD (-Z)
      u.rearDiffuserGroup.position.set(0, 0, -e * 0.42);

      u.shelfGroup.visible = showShelf && pose !== 'ceiling' && pose !== 'floor';
      u.shelfGroup.position.set(0, 0, 0);
      u.suspensionGroup.position.set(0, dowelSplit, 0);

      u.cadLines.forEach((line) => {
        line.visible = showCad;
      });

      let maxSlideInUnit = 0;
      u.ledPanels.forEach((panel) => {
        const isZoneSelected = selectedZone === panel.zoneKey;
        const targetSlide = isZoneSelected ? 1 : 0;
        if (Math.abs(targetSlide - panel.currentSlide) > 0.002) {
          panel.currentSlide = THREE.MathUtils.damp(panel.currentSlide, targetSlide, 10, dt);
          isPanelAnimating = true;
        } else {
          panel.currentSlide = targetSlide;
        }
        if (panel.currentSlide > maxSlideInUnit) maxSlideInUnit = panel.currentSlide;

        const baseForwardZ = e * 0.24;
        const zoneForwardZ = panel.currentSlide * 0.30;
        panel.group.position.set(0, 0, baseForwardZ + zoneForwardZ);

        panel.cadLines.forEach((line) => {
          line.visible = showCad;
        });

        // Extracted / selected zone is unpowered (LEDs OFF), while all remaining panels stay lit ON
        const isUnpowered = isZoneSelected;
        panel.ledHaloInstanced.visible = !isUnpowered;

        if (
          isUnpowered !== panel.wasUnpowered ||
          animateRgb ||
          e > 0.02 ||
          selectedZone !== null ||
          panel.currentSlide > 0.02
        ) {
          panel.wasUnpowered = isUnpowered;
          let idx = 0;
          for (let b = 0; b < panel.barCount; b++) {
            const globalRow = panel.panelIndex * panel.barCount + b;
            for (let c = 0; c < panel.diodesPerBar; c++) {
              if (isUnpowered) {
                _color.setHex(0x1f2530);
                panel.ledInstanced.setColorAt(idx, _color);
                _color.setHex(0x000000);
                panel.ledHaloInstanced.setColorAt(idx, _color);
              } else {
                const wave = Math.sin(t * 2.4 + globalRow * 0.28 + c * 0.22);
                const h = (baseHue + globalRow * 0.016 + Math.sin(t + c * 0.25) * 0.045 + 1) % 1;
                const coreL = 0.68 + wave * 0.22;
                const haloL = 0.48 + wave * 0.2;
                _color.setHSL(h, 0.94, coreL);
                panel.ledInstanced.setColorAt(idx, _color);
                _color.setHSL(h, 0.96, haloL);
                panel.ledHaloInstanced.setColorAt(idx, _color);
              }
              idx++;
            }
          }
          if (panel.ledInstanced.instanceColor) {
            panel.ledInstanced.instanceColor.needsUpdate = true;
          }
          if (panel.ledHaloInstanced.instanceColor) {
            panel.ledHaloInstanced.instanceColor.needsUpdate = true;
          }
        }
      });

      const ledExposed = e > 0.02 || maxSlideInUnit > 0.02;
      const cavityIntensity = ledExposed ? 3.2 : 0.45;
      u.cavityLightUpper.color.setHSL(baseHue, 0.88, 0.62);
      u.cavityLightLower.color.setHSL((baseHue + 0.03) % 1, 0.88, 0.62);
      u.cavityLightUpper.intensity = cavityIntensity;
      u.cavityLightLower.intensity = cavityIntensity;

      const baseScreenZ = e * 0.54;
      const pushedScreenZ = (e * 0.24 + 0.44) * maxSlideInUnit;
      u.frontPanelGroup.position.set(0, 0, Math.max(baseScreenZ, pushedScreenZ));
      u.shelfGroup.position.set(0, 0, Math.max(baseScreenZ, pushedScreenZ));
    });

    return isPanelAnimating;
  };

  const dispose = () => {
    powerCable.geometry.dispose();
    disposables.forEach((d) => d.dispose());
  };

  return {
    root,
    updateState,
    dispose,
  };
}
