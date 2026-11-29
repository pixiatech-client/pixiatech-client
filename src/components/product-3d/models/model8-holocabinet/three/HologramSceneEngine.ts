import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { BACKGROUND_THEMES, SCENE_SCALE } from '../data/productSpecifications';
import {
  createInitialFanPhysicsState,
  stepFanPhysics,
} from '../simulation/fanPhysics';
import type {
  BackgroundThemeId,
  CameraPreset,
  FanPhysicsState,
  HologramSettings,
  ModelConfigurationId,
  SpeedPreset,
  SubsystemFocusId,
} from '../types/configurator';
import {
  buildFanModuleRig,
  buildMultiFanMatrixBoxRig,
  buildSannanCabinetRig,
  createSharedCabinetResources,
  type CabinetRig,
  type FanModuleRig,
  type SharedCabinetResources,
} from './CabinetBuilder';
import { buildHologramFishRig, type HologramFishRig } from './HologramFishBuilder';
import { createContactShadowTexture } from './proceduralTextures';

export interface SceneTelemetrySnapshot {
  operationalState: FanPhysicsState['operationalState'];
  normalizedSpeed: number;
  isPaused: boolean;
  targetRunning: boolean;
}

interface CameraGoal {
  position: THREE.Vector3;
  target: THREE.Vector3;
  active: boolean;
}

function detectSoftwareWebGL(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class HologramSceneEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  private sharedResources: SharedCabinetResources;
  private studioGroup = new THREE.Group();
  private modelGroup = new THREE.Group();
  private contactShadowTexture: THREE.CanvasTexture;

  private activeCabinets: CabinetRig[] = [];
  private activeSingleFan: FanModuleRig | null = null;
  private activeHolograms: HologramFishRig[] = [];
  private hologramPointLight: THREE.PointLight;
  private floorReflector!: Reflector;
  private reflectorMaterial!: THREE.ShaderMaterial;
  private fillLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;

  private currentModelId: ModelConfigurationId = 'sn-1x3';
  private fanPhysics: FanPhysicsState = createInitialFanPhysicsState();
  private hologramSettings: HologramSettings = {
    visible: true,
    sourceMode: 'video-alpha',
    brightness: 88,
    glowIntensity: 82,
    lightEffectsEnabled: true,
    ledRimEnabled: true,
    angleOffsetDeg: 0,
    customVideoUrl: null,
    customVideoName: null,
  };

  private targetExploded = 0; // 0..1
  private currentExploded = 0;

  private toggledFans: [boolean, boolean, boolean] = [true, true, true];
  private inspectedSubsystem: SubsystemFocusId = null;
  private isInViewport = true;
  private intersectionObserver: IntersectionObserver | null = null;
  private currentFanSlides = [0, 0, 0];
  private targetFanSlides = [0, 0, 0];
  private currentBezelInspect = 0;
  private targetBezelInspect = 0;
  private currentRearInspect = 0;
  private targetRearInspect = 0;

  private cameraGoal: CameraGoal = {
    position: new THREE.Vector3(1.15, 1.05, 2.25),
    target: new THREE.Vector3(0, 0.78, 0),
    active: false,
  };

  private onTelemetry: (snap: SceneTelemetrySnapshot) => void;
  private lastTelemetryTime = 0;

  private frameId = 0;
  private lastTimestamp = 0;
  private elapsedSim = 0;
  private continuousActive = false;
  private renderBusy = false;
  private renderDirty = false;
  private disposed = false;

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, onTelemetry: (snap: SceneTelemetrySnapshot) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: true,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    const maxDpr = typeof window !== 'undefined' && window.innerWidth < 768 ? 1.5 : 2;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, maxDpr));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'hologram-webgl-canvas');

    container.appendChild(this.renderer.domElement);

    const initialTheme = BACKGROUND_THEMES['amber-night'];
    this.scene = new THREE.Scene();
    this.scene.background = null;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 45);
    this.camera.position.set(1.55, 1.08, 3.25);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.78, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.075;
    this.controls.minDistance = 0.55;
    this.controls.maxDistance = 9.5;
    this.controls.maxPolarAngle = Math.PI * 0.492;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.cameraGoal.active = false;
    });
    this.controls.addEventListener('change', () => {
      if (!this.continuousActive) {
        this.requestRender();
      }
    });

    this.contactShadowTexture = createContactShadowTexture(256);
    this.sharedResources = createSharedCabinetResources(this.isSoftwareGl, () => {
      if (!this.disposed && !this.continuousActive) {
        this.requestRender();
      }
    });

    this.hologramPointLight = new THREE.PointLight(0xfb923c, 0, 2.8, 2);
    this.hologramPointLight.position.set(0, 0.96, 0.42);
    this.scene.add(this.hologramPointLight);

    this.setupStudioEnvironment(initialTheme);
    this.scene.add(this.studioGroup);
    this.scene.add(this.modelGroup);

    this.buildModelConfiguration('sn-1x3', true);
    this.emitTelemetry(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          const visible = entry.isIntersecting;
          if (visible === this.isInViewport) return;
          this.isInViewport = visible;
          if (visible) {
            if (this.continuousActive) {
              this.lastTimestamp = performance.now();
              this.scheduleNextTick();
            } else if (this.renderDirty) {
              this.requestRender();
            }
          } else {
            cancelAnimationFrame(this.frameId);
            clearTimeout(this.frameId);
          }
        },
        { rootMargin: '200px 0px' }
      );
      this.intersectionObserver.observe(this.container);
    }

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.stopLoop();
    });

    this.requestRender();
  }

  private setupStudioEnvironment(initialTheme: (typeof BACKGROUND_THEMES)['amber-night']) {
    // Planar mirror reflector floor fading radially into the transparent card background (pixiatech.com)
    const reflectorGeo = new THREE.CircleGeometry(3.2, 64);
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const reflSize = this.isSoftwareGl ? 256 : isMobile ? 512 : 1024;
    this.floorReflector = new Reflector(reflectorGeo, {
      clipBias: 0.003,
      textureWidth: reflSize,
      textureHeight: reflSize,
      color: 0x8892a0,
    });
    this.floorReflector.rotation.x = -Math.PI / 2;
    this.floorReflector.position.y = 0.0;
    this.floorReflector.renderOrder = 1;

    this.reflectorMaterial = this.floorReflector.material as THREE.ShaderMaterial;
    this.reflectorMaterial.uniforms.uGlowColor = {
      value: new THREE.Color(initialTheme.floorGlowHex),
    };
    this.reflectorMaterial.uniforms.uGlowOpacity = {
      value: initialTheme.floorGlowOpacity,
    };
    this.reflectorMaterial.vertexShader = `
      uniform mat4 textureMatrix;
      varying vec4 vUv;
      varying vec2 vCircleUv;
      void main() {
        vCircleUv = uv;
        vUv = textureMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `;
    this.reflectorMaterial.fragmentShader = `
      uniform vec3 color;
      uniform sampler2D tDiffuse;
      uniform vec3 uGlowColor;
      uniform float uGlowOpacity;
      varying vec4 vUv;
      varying vec2 vCircleUv;
      void main() {
        float dist = length(vCircleUv - vec2(0.5)) * 2.0;
        float radial = smoothstep(1.0, 0.14, dist);
        if (radial <= 0.005) discard;
        vec4 refl = texture2DProj(tDiffuse, vUv);
        vec3 studioFloor = uGlowColor * (0.45 + 0.55 * radial) * radial;
        vec3 mirrored = refl.rgb * refl.a * 0.55;
        vec3 finalCol = mix(studioFloor, mirrored + studioFloor * 0.3, refl.a * 0.82);
        float finalAlpha = radial * clamp(uGlowOpacity * 1.5 + refl.a * 0.52, 0.0, 0.9);
        gl_FragColor = vec4(finalCol, finalAlpha);
      }
    `;
    this.reflectorMaterial.transparent = true;
    this.reflectorMaterial.depthWrite = false;
    this.reflectorMaterial.needsUpdate = true;
    this.studioGroup.add(this.floorReflector);

    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1a1510, 0.65);
    this.studioGroup.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.9);
    keyLight.position.set(2.8, 4.2, 3.2);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -2.6;
    keyLight.shadow.camera.right = 2.6;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -0.6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.studioGroup.add(keyLight);

    this.fillLight = new THREE.DirectionalLight(initialTheme.fillLightHex, 0.9);
    this.fillLight.position.set(-3.2, 2.2, 2.4);
    this.studioGroup.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(initialTheme.rimLightHex, 1.15);
    this.rimLight.position.set(2.2, 2.8, -2.8);
    this.studioGroup.add(this.rimLight);

    if (!this.isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const leftSoftbox = new THREE.RectAreaLight(0xdbeafe, 2.4, 1.6, 2.4);
      leftSoftbox.position.set(-2.2, 1.4, 1.2);
      leftSoftbox.lookAt(0, 1.0, 0);
      this.studioGroup.add(leftSoftbox);

      const rightSoftbox = new THREE.RectAreaLight(0xffedd5, 2.0, 1.6, 2.4);
      rightSoftbox.position.set(2.4, 1.5, 1.1);
      rightSoftbox.lookAt(0, 1.0, 0);
      this.studioGroup.add(rightSoftbox);
    }
  }

  public setBackgroundTheme(themeId: BackgroundThemeId) {
    const theme = BACKGROUND_THEMES[themeId];
    if (this.reflectorMaterial?.uniforms?.uGlowColor) {
      this.reflectorMaterial.uniforms.uGlowColor.value.setHex(theme.floorGlowHex);
      this.reflectorMaterial.uniforms.uGlowOpacity.value = theme.floorGlowOpacity;
    }

    this.fillLight.color.setHex(theme.fillLightHex);
    this.rimLight.color.setHex(theme.rimLightHex);

    if (!this.continuousActive) {
      this.requestRender();
    }
  }

  public setSubsystemInspection(
    toggledFans: [boolean, boolean, boolean],
    inspectedSubsystem: SubsystemFocusId
  ) {
    const prevSubsystem = this.inspectedSubsystem;
    this.toggledFans = [...toggledFans] as [boolean, boolean, boolean];
    this.inspectedSubsystem = inspectedSubsystem;

    const anyFanCut = toggledFans.some((on) => !on);
    this.targetFanSlides = [
      toggledFans[0] ? (inspectedSubsystem === '02' ? 0.06 : 0) : 0.16,
      toggledFans[1] ? (inspectedSubsystem === '02' ? 0.06 : 0) : 0.16,
      toggledFans[2] ? (inspectedSubsystem === '02' ? 0.06 : 0) : 0.16,
    ];
    this.targetBezelInspect = anyFanCut || inspectedSubsystem === '03' ? 0.28 : 0;
    this.targetRearInspect =
      inspectedSubsystem === 'SN-SYNC' || inspectedSubsystem === '04' || inspectedSubsystem === '03'
        ? 0.24
        : 0;

    if (inspectedSubsystem === 'SN-SYNC' && prevSubsystem !== 'SN-SYNC') {
      const dist = this.currentModelId === 'multi-splicing' ? 3.2 : 2.35;
      this.cameraGoal.position.set(dist * 0.72, 0.92, -dist * 0.95);
      this.cameraGoal.target.set(0, 0.72, 0);
      this.cameraGoal.active = true;
    } else if (prevSubsystem === 'SN-SYNC' && inspectedSubsystem !== 'SN-SYNC') {
      this.setCameraPreset('threeQuarter', false);
    }

    this.ensureLoopOrRender();
  }

  private clearActiveModels() {
    for (const cab of this.activeCabinets) {
      cab.dispose();
    }
    this.activeCabinets = [];

    if (this.activeSingleFan) {
      const list = this.activeSingleFan.root.userData.localGeometries as THREE.BufferGeometry[] | undefined;
      if (list) list.forEach((g) => g.dispose());
      this.activeSingleFan.bladeMaterials.forEach((m) => m.dispose());
      this.activeSingleFan.ledStripMaterials.forEach((m) => m.dispose());
      this.activeSingleFan.blurMaterial.dispose();
      this.activeSingleFan = null;
    }

    for (const holo of this.activeHolograms) {
      holo.dispose();
    }
    this.activeHolograms = [];

    while (this.modelGroup.children.length > 0) {
      const child = this.modelGroup.children[0];
      this.modelGroup.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.userData.ephemeralGeo) {
          obj.geometry.dispose();
          if (obj.material instanceof THREE.Material) obj.material.dispose();
        }
      });
    }
  }

  public buildModelConfiguration(modelId: ModelConfigurationId, snapCamera = false) {
    this.currentModelId = modelId;
    this.clearActiveModels();

    const addShadowDisc = (x: number, width: number, depth: number) => {
      const geo = new THREE.PlaneGeometry(width, depth);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        map: this.contactShadowTexture,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const disc = new THREE.Mesh(geo, mat);
      disc.position.set(x, 0.004, 0);
      disc.userData.ephemeralGeo = true;
      this.modelGroup.add(disc);
    };

    if (modelId === 'sn-1x3') {
      const cab = buildSannanCabinetRig(this.sharedResources, this.isSoftwareGl);
      this.activeCabinets.push(cab);
      this.modelGroup.add(cab.root);
      addShadowDisc(0, 1.25, 0.72);

      const fish = buildHologramFishRig();
      fish.syncSource(this.hologramSettings);
      cab.hologramMountGroup.add(fish.root);
      this.activeHolograms.push(fish);
    } else if (modelId === 'single-module') {
      const pedestalGroup = new THREE.Group();

      const plinthGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.04, 32);
      const plinth = new THREE.Mesh(plinthGeo, this.sharedResources.anodizedBlackMat);
      plinth.position.y = 0.02;
      plinth.userData.ephemeralGeo = true;
      pedestalGroup.add(plinth);

      const poleGeo = new THREE.CylinderGeometry(0.026, 0.032, 0.74, 20);
      const pole = new THREE.Mesh(poleGeo, this.sharedResources.brushedSteelMat);
      pole.position.set(0, 0.39, -0.06);
      pole.userData.ephemeralGeo = true;
      pedestalGroup.add(pole);

      this.modelGroup.add(pedestalGroup);
      addShadowDisc(0, 0.78, 0.78);

      const fanRig = buildFanModuleRig(this.sharedResources, 0.78, 0.0);
      this.activeSingleFan = fanRig;
      this.modelGroup.add(fanRig.root);

      const fish = buildHologramFishRig();
      fish.root.scale.setScalar(0.62);
      fish.root.position.set(0, 0.78, 0.24);
      fish.syncSource(this.hologramSettings);
      this.modelGroup.add(fish.root);
      this.activeHolograms.push(fish);
    } else {
      // Unified Grand Open Matrix Box with 6x3 interlocking fans & zero vertical cabinet dividers
      const matrixBox = buildMultiFanMatrixBoxRig(this.sharedResources, this.isSoftwareGl);
      this.activeCabinets.push(matrixBox);
      this.modelGroup.add(matrixBox.root);
      addShadowDisc(0, 3.6, 0.95);

      const heroFish = buildHologramFishRig();
      heroFish.syncSource(this.hologramSettings);
      matrixBox.hologramMountGroup.add(heroFish.root);
      this.activeHolograms.push(heroFish);
    }

    this.applyFanVisuals();
    this.setCameraPreset('threeQuarter', snapCamera);
    this.ensureLoopOrRender();
  }

  public setCameraPreset(preset: CameraPreset, immediate = false) {
    const resolved = preset === 'reset' ? 'threeQuarter' : preset;
    let targetY = 0.62;
    let distScale = 1.48;

    if (this.currentModelId === 'single-module') {
      targetY = 0.64;
      distScale = 0.78;
    } else if (this.currentModelId === 'multi-splicing') {
      targetY = 0.68;
      distScale = 1.98;
    }

    const pos = new THREE.Vector3();
    switch (resolved) {
      case 'front':
        pos.set(0, targetY + 0.08, 2.65 * distScale);
        break;
      case 'profile':
        pos.set(2.55 * distScale, targetY + 0.08, 0.16);
        break;
      case 'back':
        pos.set(0, targetY + 0.1, -2.65 * distScale);
        break;
      case 'threeQuarter':
      default:
        pos.set(1.12 * distScale, targetY + 0.22, 2.35 * distScale);
        break;
    }

    const tgt = new THREE.Vector3(0, targetY, 0);

    if (immediate) {
      this.camera.position.copy(pos);
      this.controls.target.copy(tgt);
      this.controls.update();
      this.cameraGoal.active = false;
      this.requestRender();
    } else {
      this.cameraGoal.position.copy(pos);
      this.cameraGoal.target.copy(tgt);
      this.cameraGoal.active = true;
      this.ensureLoopOrRender();
    }
  }

  public startFans() {
    this.fanPhysics = {
      ...this.fanPhysics,
      targetRunning: true,
      isPaused: false,
    };
    this.emitTelemetry(true);
    this.ensureLoopOrRender();
  }

  public stopFans() {
    this.fanPhysics = {
      ...this.fanPhysics,
      targetRunning: false,
      isPaused: false,
    };
    this.emitTelemetry(true);
    this.ensureLoopOrRender();
  }

  public togglePauseFans() {
    this.fanPhysics = {
      ...this.fanPhysics,
      isPaused: !this.fanPhysics.isPaused,
    };
    this.emitTelemetry(true);
    this.ensureLoopOrRender();
  }

  public restartFans() {
    this.fanPhysics = {
      ...createInitialFanPhysicsState(),
      speedPreset: this.fanPhysics.speedPreset,
      targetRunning: true,
      isPaused: false,
    };
    this.emitTelemetry(true);
    this.ensureLoopOrRender();
  }

  public setSpeedPreset(preset: SpeedPreset) {
    this.fanPhysics = {
      ...this.fanPhysics,
      speedPreset: preset,
    };
    this.emitTelemetry(true);
    this.ensureLoopOrRender();
  }

  public setExplodedAmount(percent: number) {
    this.targetExploded = THREE.MathUtils.clamp(percent / 100, 0, 1);
    this.ensureLoopOrRender();
  }

  public updateHologramSettings(next: HologramSettings) {
    const sourceChanged =
      next.sourceMode !== this.hologramSettings.sourceMode ||
      next.customVideoUrl !== this.hologramSettings.customVideoUrl;
    this.hologramSettings = { ...next };

    this.syncPerimeterLedMaterial();

    if (sourceChanged) {
      for (const holo of this.activeHolograms) {
        holo.syncSource(this.hologramSettings);
      }
    }
    this.ensureLoopOrRender();
  }

  private syncPerimeterLedMaterial() {
    const on = this.hologramSettings.ledRimEnabled;
    const lumFactor = 0.6 + (this.hologramSettings.brightness / 100) * 0.8;
    this.sharedResources.whiteRimLedMat.color.setHex(on ? 0xffffff : 0x272b33);
    this.sharedResources.whiteRimLedMat.emissive.setHex(on ? 0xffffff : 0x000000);
    this.sharedResources.whiteRimLedMat.emissiveIntensity = on ? 2.2 * lumFactor : 0.0;
  }

  private shouldRunContinuousLoop(): boolean {
    const spinning = this.fanPhysics.normalizedSpeed > 0.001 || this.fanPhysics.targetRunning;
    const exploding = Math.abs(this.currentExploded - this.targetExploded) > 0.002;
    const inspecting =
      Math.abs(this.currentBezelInspect - this.targetBezelInspect) > 0.002 ||
      Math.abs(this.currentRearInspect - this.targetRearInspect) > 0.002 ||
      this.currentFanSlides.some((val, idx) => Math.abs(val - this.targetFanSlides[idx]) > 0.002);
    const cameraGliding = this.cameraGoal.active;
    return (spinning && !this.fanPhysics.isPaused) || exploding || inspecting || cameraGliding;
  }

  private ensureLoopOrRender() {
    if (this.disposed) return;
    if (this.shouldRunContinuousLoop()) {
      if (!this.continuousActive) {
        this.continuousActive = true;
        this.lastTimestamp = performance.now();
        this.scheduleNextTick();
      }
    } else {
      this.requestRender();
    }
  }

  private scheduleNextTick() {
    if (this.disposed || !this.isInViewport) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        if (!this.disposed && this.continuousActive) {
          this.tick(performance.now());
        }
      });
    } else {
      this.frameId = requestAnimationFrame((now) => this.tick(now));
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 8);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 95);
      }
    };
    this.frameId = window.setTimeout(poll, 8);
  }

  private requestRender() {
    if (this.disposed || this.renderBusy || !this.isInViewport) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;
      this.controls.update();
      this.applyFanVisuals();
      this.renderer.render(this.scene, this.camera);
      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty && !this.continuousActive) {
          this.requestRender();
        }
      };
      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  private tick(now: number) {
    if (this.disposed) return;
    const dt = Math.min(0.25, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    if (!this.fanPhysics.isPaused) {
      this.elapsedSim += dt;
      this.fanPhysics = stepFanPhysics(this.fanPhysics, dt);
    }

    this.currentExploded =
      Math.abs(this.currentExploded - this.targetExploded) > 0.001
        ? THREE.MathUtils.damp(this.currentExploded, this.targetExploded, 6.5, dt)
        : this.targetExploded;

    this.currentBezelInspect =
      Math.abs(this.currentBezelInspect - this.targetBezelInspect) > 0.001
        ? THREE.MathUtils.damp(this.currentBezelInspect, this.targetBezelInspect, 7.0, dt)
        : this.targetBezelInspect;

    this.currentRearInspect =
      Math.abs(this.currentRearInspect - this.targetRearInspect) > 0.001
        ? THREE.MathUtils.damp(this.currentRearInspect, this.targetRearInspect, 7.0, dt)
        : this.targetRearInspect;

    for (let i = 0; i < 3; i++) {
      this.currentFanSlides[i] =
        Math.abs(this.currentFanSlides[i] - this.targetFanSlides[i]) > 0.001
          ? THREE.MathUtils.damp(this.currentFanSlides[i], this.targetFanSlides[i], 7.0, dt)
          : this.targetFanSlides[i];
    }

    if (this.cameraGoal.active) {
      const k = 1 - Math.exp(-6.5 * dt);
      this.camera.position.lerp(this.cameraGoal.position, k);
      this.controls.target.lerp(this.cameraGoal.target, k);
      if (
        this.camera.position.distanceTo(this.cameraGoal.position) < 0.015 &&
        this.controls.target.distanceTo(this.cameraGoal.target) < 0.01
      ) {
        this.camera.position.copy(this.cameraGoal.position);
        this.controls.target.copy(this.cameraGoal.target);
        this.cameraGoal.active = false;
      }
    }

    this.controls.update();
    this.applyFanVisuals();
    this.renderer.render(this.scene, this.camera);

    if (now - this.lastTelemetryTime > 125) {
      this.emitTelemetry(false, now);
    }

    if (this.shouldRunContinuousLoop()) {
      this.scheduleNextTick();
    } else {
      this.continuousActive = false;
      this.emitTelemetry(true, now);
    }
  }

  private emitTelemetry(force: boolean, now = performance.now()) {
    if (!force && now - this.lastTelemetryTime < 125) return;
    this.lastTelemetryTime = now;
    document.body.dataset.state = this.fanPhysics.operationalState;
    this.onTelemetry({
      operationalState: this.fanPhysics.operationalState,
      normalizedSpeed: this.fanPhysics.normalizedSpeed,
      isPaused: this.fanPhysics.isPaused,
      targetRunning: this.fanPhysics.targetRunning,
    });
  }

  private applyFanVisuals() {
    const exp = this.currentExploded;
    const { bladeOpacity, motionBlurOpacity, hologramVisibility, rotorAngle, normalizedSpeed } =
      this.fanPhysics;

    const applyRig = (
      rig: FanModuleRig,
      phaseOffset: number,
      moduleExplodeZ: number,
      fanEnabled: boolean
    ) => {
      const effSpeed = fanEnabled ? normalizedSpeed : 0;
      const effBladeOpacity = fanEnabled ? bladeOpacity : 1.0;
      const effBlurOpacity = fanEnabled ? motionBlurOpacity : 0.0;

      rig.rotorGroup.rotation.z = fanEnabled ? rotorAngle + phaseOffset : phaseOffset;
      rig.rotorGroup.position.z = 0.012 + exp * 0.14;
      rig.motorGroup.position.z = exp * 0.06;
      rig.mountBracketGroup.position.z = -exp * 0.08;
      rig.root.position.z = rig.baseLocalPosition.z + moduleExplodeZ;
      rig.root.rotation.x = THREE.MathUtils.degToRad(this.hologramSettings.angleOffsetDeg * 0.35);

      for (const m of rig.bladeMaterials) {
        m.opacity = effBladeOpacity;
      }
      for (const m of rig.ledStripMaterials) {
        m.opacity = Math.max(effBladeOpacity, 0.2 * effSpeed);
        m.emissiveIntensity = fanEnabled
          ? 0.25 +
            effSpeed *
              (this.hologramSettings.lightEffectsEnabled
                ? 1.55 * (this.hologramSettings.brightness / 100)
                : 0.45)
          : 0.02;
      }

      rig.blurDiscMesh.visible = effBlurOpacity > 0.015;
      rig.blurMaterial.uniforms.uTime.value = this.elapsedSim;
      rig.blurMaterial.uniforms.uBlurOpacity.value = effBlurOpacity;
      rig.blurMaterial.uniforms.uSpeed.value = effSpeed;
    };

    const frontBezelZ = Math.max(exp * 0.34, this.currentBezelInspect);
    const rearZ = -Math.max(exp * 0.24, this.currentRearInspect);
    const baseLift = this.inspectedSubsystem === '01' ? 0.035 : 0;

    let maxFrontObstacleZ = 0.25;

    for (const cab of this.activeCabinets) {
      cab.frontBezelGroup.position.z = frontBezelZ;
      cab.internalsGroup.position.z = rearZ;
      cab.baseGroup.position.y = -exp * 0.06 - baseLift;

      let maxSlideZ = 0;
      cab.fanModules.forEach((fan, idx) => {
        const rowIdx = cab.isMatrixBox ? Math.floor(idx / 6) : idx;
        const fanOn = this.toggledFans[rowIdx] ?? true;
        const slideZ = Math.max(exp * 0.14, this.currentFanSlides[rowIdx] ?? 0);
        if (slideZ > maxSlideZ) maxSlideZ = slideZ;
        applyRig(fan, idx * 0.35, slideZ, fanOn);
      });

      const cabDepthHalf = cab.isMatrixBox
        ? SCENE_SCALE.matrixDepth / 2
        : SCENE_SCALE.cabinetDepth / 2;
      const bezelForwardZ = cabDepthHalf + frontBezelZ + 0.02;
      const fanForwardZ = maxSlideZ + exp * 0.14 + 0.05;
      maxFrontObstacleZ = Math.max(bezelForwardZ, fanForwardZ);

      // GUARANTEE: Hologram fish is ALWAYS positioned OUT IN FRONT in 1st position!
      cab.hologramMountGroup.position.z = maxFrontObstacleZ + 0.22;
    }

    if (this.activeSingleFan) {
      const fanOn = this.toggledFans[0] ?? true;
      const slideZ = Math.max(exp * 0.14, this.currentFanSlides[0] ?? 0);
      applyRig(this.activeSingleFan, 0, slideZ, fanOn);
      maxFrontObstacleZ = slideZ + exp * 0.14 + 0.24;
    }

    const activeModulesRatio =
      this.currentModelId === 'single-module'
        ? this.toggledFans[0]
          ? 1
          : 0
        : this.toggledFans.filter(Boolean).length / 3;

    const isMultiMatrix = this.currentModelId === 'multi-splicing';
    for (const holo of this.activeHolograms) {
      if (this.currentModelId === 'single-module') {
        holo.root.position.z = maxFrontObstacleZ;
      }
      holo.update(
        this.elapsedSim,
        hologramVisibility * activeModulesRatio,
        this.hologramSettings,
        this.fanPhysics.isPaused,
        isMultiMatrix
      );
    }

    const lightPower =
      this.hologramSettings.visible && this.hologramSettings.lightEffectsEnabled
        ? hologramVisibility *
          activeModulesRatio *
          (this.hologramSettings.glowIntensity / 100) *
          (this.hologramSettings.brightness / 100) *
          3.4
        : 0;
    this.hologramPointLight.intensity = lightPower;
    this.hologramPointLight.position.z = maxFrontObstacleZ + 0.25;
  }

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (!this.continuousActive) {
      this.requestRender();
    }
  }

  private stopLoop() {
    this.continuousActive = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  }

  public dispose() {
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver.disconnect();
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.controls.dispose();
    this.clearActiveModels();
    this.sharedResources.dispose();
    this.contactShadowTexture.dispose();
    this.floorReflector?.dispose();

    this.studioGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (obj.material instanceof THREE.Material) obj.material.dispose();
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
