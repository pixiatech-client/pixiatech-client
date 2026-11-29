import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import {
  AMBIANCE_PRESETS,
  AmbianceId,
  CameraPresetId,
  INSTALL_POSES,
  InstallPoseId,
  LIGHTBOX_FORMATS,
  LayerId,
  LightboxFormatId,
  VISUAL_PRESETS,
  VisualPresetId,
  clampExplodePercent,
  formatTopBadgeSpecs,
  getCameraPresetForScene,
} from '../config/lightboxConfig';
import { buildSegLightbox, SegLightboxAssembly } from '../three/buildSegLightbox';
import {
  createControllerTopStickerTexture,
  createSegCanvasRenderer,
  SegCanvasRenderer,
} from '../three/proceduralTextures';

interface SegViewport3DProps {
  formatId: LightboxFormatId;
  poseId: InstallPoseId;
  explodePercent: number;
  cameraPreset: CameraPresetId;
  cameraRequestNonce: number;
  ambianceId: AmbianceId;
  visualPreset: VisualPresetId;
  animateRgb: boolean;
  showFeet: boolean;
  showShelf: boolean;
  showCad: boolean;
  activeLayer: LayerId | null;
  selectedZone: string | null;
  onChangeFormat: (id: LightboxFormatId) => void;
  onChangePose: (id: InstallPoseId) => void;
  onChangeExplode: (percent: number) => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onChangeAmbiance: (id: AmbianceId) => void;
  onChangeVisualPreset: (id: VisualPresetId) => void;
  onToggleAnimateRgb: () => void;
  onToggleFeet: () => void;
  onToggleShelf: () => void;
  onToggleCad: () => void;
  onResetCamera: () => void;
}

const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const SegViewport3D: React.FC<SegViewport3DProps> = ({
  formatId,
  poseId,
  explodePercent,
  cameraPreset,
  cameraRequestNonce,
  ambianceId,
  visualPreset,
  animateRgb,
  showFeet,
  showShelf,
  showCad,
  activeLayer,
  selectedZone,
  onChangeFormat,
  onChangePose,
  onChangeExplode,
  onSelectCameraPreset,
  onChangeAmbiance,
  onChangeVisualPreset,
  onToggleAnimateRgb,
  onToggleFeet,
  onToggleShelf,
  onToggleCad,
  onResetCamera,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [controlsOpen, setControlsOpen] = useState(true);
  const [webglError, setWebglError] = useState(false);
  const [heroLoaded, setHeroLoaded] = useState(false);

  // Sur mobile (< 768px), masquer la fenêtre des contrôles par défaut
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setControlsOpen(false);
    }
  }, []);

  const format = LIGHTBOX_FORMATS[formatId];
  const pose = INSTALL_POSES[poseId];
  const topBadge = formatTopBadgeSpecs(format, pose);

  // Mutable refs so React UI updates never tear down the WebGLRenderer
  const stateRef = useRef({
    formatId,
    poseId,
    explodeTarget: clampExplodePercent(explodePercent) / 100,
    explodeCurrent: clampExplodePercent(explodePercent) / 100,
    visualPreset,
    animateRgb,
    showFeet,
    showShelf,
    showCad,
    activeLayer,
    selectedZone,
    ambianceId,
    cameraTransitionActive: false,
  });

  const sceneRefs = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    assembly?: SegLightboxAssembly | null;
    canvasTex?: SegCanvasRenderer;
    controllerStickerTex?: THREE.Texture;
    keyLight?: THREE.DirectionalLight;
    rimLight?: THREE.SpotLight;
    floorGlowMat?: THREE.MeshBasicMaterial;
    requestRender?: () => void;
    rebuildModel?: () => void;
    applyCameraGoal?: (
      preset: CameraPresetId,
      fmtId: LightboxFormatId,
      layer: LayerId | null,
      poseVal: InstallPoseId
    ) => void;
  }>({});

  // Sync scalar props to stateRef
  useEffect(() => {
    stateRef.current.explodeTarget = clampExplodePercent(explodePercent) / 100;
    stateRef.current.visualPreset = visualPreset;
    stateRef.current.animateRgb = animateRgb;
    stateRef.current.showFeet = showFeet;
    stateRef.current.showShelf = showShelf;
    stateRef.current.showCad = showCad;
    stateRef.current.activeLayer = activeLayer;
    stateRef.current.selectedZone = selectedZone;
    stateRef.current.ambianceId = ambianceId;

    const amb = AMBIANCE_PRESETS[ambianceId];
    if (sceneRefs.current.keyLight && sceneRefs.current.rimLight) {
      sceneRefs.current.keyLight.color.setHex(amb.studioKeyHex);
      sceneRefs.current.rimLight.color.setHex(amb.studioRimHex);
    }
    if (sceneRefs.current.floorGlowMat) {
      sceneRefs.current.floorGlowMat.color.setHex(amb.studioRimHex);
    }

    if (sceneRefs.current.canvasTex) {
      sceneRefs.current.canvasTex.renderFrame(
        performance.now() * 0.001,
        visualPreset,
        animateRgb,
        stateRef.current.poseId,
        stateRef.current.formatId
      );
    }
    sceneRefs.current.requestRender?.();
  }, [explodePercent, visualPreset, animateRgb, showFeet, showShelf, showCad, activeLayer, selectedZone, ambianceId]);

  // Rebuild 3D geometry when format or pose changes
  useEffect(() => {
    stateRef.current.formatId = formatId;
    stateRef.current.poseId = poseId;
    if (sceneRefs.current.controls) {
      sceneRefs.current.controls.maxPolarAngle =
        poseId === 'ceiling' ? Math.PI * 0.72 : Math.PI * 0.515;
    }
    if (sceneRefs.current.canvasTex) {
      sceneRefs.current.canvasTex.renderFrame(
        performance.now() * 0.001,
        stateRef.current.visualPreset,
        stateRef.current.animateRgb,
        poseId,
        formatId
      );
    }
    sceneRefs.current.rebuildModel?.();
    sceneRefs.current.applyCameraGoal?.(cameraPreset, formatId, activeLayer, poseId);
    sceneRefs.current.requestRender?.();
  }, [formatId, poseId]);

  // Apply camera preset transitions on click or layer focus
  useEffect(() => {
    sceneRefs.current.applyCameraGoal?.(cameraPreset, formatId, activeLayer, poseId);
    sceneRefs.current.requestRender?.();
  }, [cameraPreset, cameraRequestNonce, activeLayer]);

  // Mount Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isMobileViewport ? 1.5 : 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('aria-label', 'Simulateur 3D interactif du stand SEG PIXIATECH');
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const handleContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x06070a);
    scene.fog = new THREE.FogExp2(0x06070a, 0.052);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 560;
    renderer.setSize(width, height, false);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.minDistance = 1.2;
    controls.maxDistance = 8.5;
    controls.maxPolarAngle = Math.PI * 0.515;

    controls.addEventListener('start', () => {
      stateRef.current.cameraTransitionActive = false;
    });

    // 3-Point Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x18181b, 0.72);
    scene.add(hemi);

    const initialAmb = AMBIANCE_PRESETS[stateRef.current.ambianceId];
    const keyLight = new THREE.DirectionalLight(initialAmb.studioKeyHex, 1.65);
    keyLight.position.set(2.8, 4.2, 3.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 3.2;
    keyLight.shadow.camera.bottom = -1.0;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.SpotLight(initialAmb.studioRimHex, 5.2, 14, Math.PI / 4, 0.65, 1.4);
    rimLight.position.set(-2.6, 3.2, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    fillLight.position.set(-3.2, 1.8, 2.5);
    scene.add(fillLight);

    // Polished Satin Slate-Silver Studio Mirror Floor matching pixiatech.com (Capture 4)
    const mirrorGeo = new THREE.CircleGeometry(12, 48);
    const reflSize = isSoftwareGl ? 384 : isMobileViewport ? 512 : 1024;
    const reflector = new Reflector(mirrorGeo, {
      clipBias: 0.003,
      textureWidth: reflSize,
      textureHeight: reflSize,
      color: 0x9aa3b2,
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.y = 0;
    scene.add(reflector);

    // Smooth slate-pewter satin floor sheen that blends cleanly into the dark horizon
    const veilCanvas = document.createElement('canvas');
    veilCanvas.width = 512;
    veilCanvas.height = 512;
    const vCtx = veilCanvas.getContext('2d')!;
    const vGrad = vCtx.createRadialGradient(256, 256, 16, 256, 256, 252);
    vGrad.addColorStop(0, 'rgba(84, 92, 106, 0.48)');
    vGrad.addColorStop(0.38, 'rgba(72, 79, 92, 0.44)');
    vGrad.addColorStop(0.7, 'rgba(34, 38, 46, 0.72)');
    vGrad.addColorStop(1, 'rgba(6, 7, 10, 0.98)');
    vCtx.fillStyle = vGrad;
    vCtx.fillRect(0, 0, 512, 512);
    const veilTex = new THREE.CanvasTexture(veilCanvas);
    const veilMat = new THREE.MeshBasicMaterial({
      map: veilTex,
      transparent: true,
      depthWrite: false,
    });
    const veilMesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), veilMat);
    veilMesh.rotation.x = -Math.PI / 2;
    veilMesh.position.y = 0.002;
    scene.add(veilMesh);

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 256;
    glowCanvas.height = 256;
    const gCtx = glowCanvas.getContext('2d')!;
    const glowGrad = gCtx.createRadialGradient(128, 128, 10, 128, 128, 128);
    glowGrad.addColorStop(0, 'rgba(255,255,255,0.24)');
    glowGrad.addColorStop(0.55, 'rgba(255,255,255,0.09)');
    glowGrad.addColorStop(1, 'rgba(255,255,255,0)');
    gCtx.fillStyle = glowGrad;
    gCtx.fillRect(0, 0, 256, 256);
    const floorGlowTex = new THREE.CanvasTexture(glowCanvas);
    const floorGlowMat = new THREE.MeshBasicMaterial({
      map: floorGlowTex,
      color: initialAmb.studioRimHex,
      transparent: true,
      depthWrite: false,
    });
    const floorGlowPlane = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 8.5), floorGlowMat);
    floorGlowPlane.rotation.x = -Math.PI / 2;
    floorGlowPlane.position.y = 0.003;
    scene.add(floorGlowPlane);

    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sCtx = shadowCanvas.getContext('2d')!;
    const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0,0,0,0.68)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.25)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 256, 256);
    const contactShadowTex = new THREE.CanvasTexture(shadowCanvas);
    const contactPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 2.2),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.004;
    scene.add(contactPlane);

    const canvasTex = createSegCanvasRenderer(renderer, () => {
      setHeroLoaded(true);
      sceneRefs.current.requestRender?.();
    });
    const controllerStickerTex = createControllerTopStickerTexture(renderer, () => {
      sceneRefs.current.requestRender?.();
    });
    sceneRefs.current = {
      renderer,
      scene,
      camera,
      controls,
      canvasTex,
      controllerStickerTex,
      keyLight,
      rimLight,
      floorGlowMat,
      assembly: null,
    };

    const rebuildModel = () => {
      if (sceneRefs.current.assembly) {
        scene.remove(sceneRefs.current.assembly.root);
        sceneRefs.current.assembly.dispose();
        sceneRefs.current.assembly = null;
      }
      const fmt = LIGHTBOX_FORMATS[stateRef.current.formatId];
      const asm = buildSegLightbox({
        format: fmt,
        pose: stateRef.current.poseId,
        showFeet: stateRef.current.showFeet,
        showShelf: stateRef.current.showShelf,
        showCad: stateRef.current.showCad,
        segTexture: canvasTex.texture,
        segTextureSecondary: canvasTex.textureSecondary,
        controllerStickerTex,
      });
      scene.add(asm.root);
      sceneRefs.current.assembly = asm;
    };

    const applyCameraGoal = (
      preset: CameraPresetId,
      fmtId: LightboxFormatId,
      layer: LayerId | null,
      poseVal: InstallPoseId
    ) => {
      const cfg = getCameraPresetForScene(preset, LIGHTBOX_FORMATS[fmtId], layer, poseVal);
      _camGoalPos.set(cfg.position[0], cfg.position[1], cfg.position[2]);
      _camGoalTarget.set(cfg.target[0], cfg.target[1], cfg.target[2]);
      stateRef.current.cameraTransitionActive = true;
    };

    sceneRefs.current.rebuildModel = rebuildModel;
    sceneRefs.current.applyCameraGoal = applyCameraGoal;

    rebuildModel();
    const initCam = getCameraPresetForScene(
      'threeQuarter',
      LIGHTBOX_FORMATS[stateRef.current.formatId],
      null,
      stateRef.current.poseId
    );
    camera.position.set(initCam.position[0], initCam.position[1], initCam.position[2]);
    controls.target.set(initCam.target[0], initCam.target[1], initCam.target[2]);
    controls.update();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Coalesced render + paced software WebGL loop
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let renderedFrames = 0;
    let lastClockMs = performance.now();
    let lastCanvasUpdateMs = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let polls = 0;
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        polls++;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED && polls < 24) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 110);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const stepAndRender = (nowMs: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (nowMs - lastClockMs) / 1000));
      lastClockMs = nowMs;

      const s = stateRef.current;
      const explodeDelta = Math.abs(s.explodeTarget - s.explodeCurrent);
      if (explodeDelta > 0.001) {
        s.explodeCurrent = THREE.MathUtils.damp(s.explodeCurrent, s.explodeTarget, 9, dt);
      } else {
        s.explodeCurrent = s.explodeTarget;
      }

      if (s.cameraTransitionActive) {
        camera.position.lerp(_camGoalPos, 1 - Math.exp(-8 * dt));
        controls.target.lerp(_camGoalTarget, 1 - Math.exp(-8 * dt));
        if (
          camera.position.distanceTo(_camGoalPos) < 0.015 &&
          controls.target.distanceTo(_camGoalTarget) < 0.015
        ) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_camGoalTarget);
          s.cameraTransitionActive = false;
        }
      }

      controls.update();

      if (s.animateRgb && nowMs - lastCanvasUpdateMs > (isSoftwareGl ? 220 : 45)) {
        lastCanvasUpdateMs = nowMs;
        canvasTex.renderFrame(nowMs * 0.001, s.visualPreset, true, s.poseId, s.formatId);
      }

      const panelsMoving =
        sceneRefs.current.assembly?.updateState({
          explodeFactor: s.explodeCurrent,
          dt,
          timeSec: nowMs * 0.001,
          animateRgb: s.animateRgb,
          visualPreset: s.visualPreset,
          activeLayer: s.activeLayer,
          selectedZone: s.selectedZone,
          showFeet: s.showFeet,
          showShelf: s.showShelf,
          showCad: s.showCad,
        }) ?? false;

      renderer.render(scene, camera);
      renderedFrames++;
      renderer.domElement.dataset.frames = String(renderedFrames);
      renderer.domElement.dataset.tris = String(renderer.info.render.triangles);

      const needsAnotherFrame =
        s.animateRgb ||
        s.cameraTransitionActive ||
        panelsMoving ||
        Math.abs(s.explodeTarget - s.explodeCurrent) > 0.001;

      return needsAnotherFrame;
    };

    let isInViewport = true;

    const requestRender = () => {
      if (disposed) return;
      if (!isInViewport) {
        renderDirty = true;
        return;
      }
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((nowMs) => {
        if (disposed) return;
        renderDirty = false;
        const keepGoing = stepAndRender(nowMs);
        const done = () => {
          renderBusy = false;
          if (!disposed && isInViewport && (renderDirty || keepGoing)) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    sceneRefs.current.requestRender = requestRender;
    controls.addEventListener('change', requestRender);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w > 0 && h > 0) {
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
          requestRender();
        }
      }
    });
    resizeObserver.observe(container);

    const intersectionObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[entries.length - 1];
              if (!entry) return;
              const visible = entry.isIntersecting;
              if (visible === isInViewport) return;
              isInViewport = visible;
              if (visible) {
                if (renderDirty || stateRef.current.animateRgb) {
                  requestRender();
                }
              } else {
                cancelAnimationFrame(frameId);
                clearTimeout(frameId);
                renderBusy = false;
              }
            },
            { rootMargin: '200px 0px' }
          )
        : null;
    intersectionObserver?.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      intersectionObserver?.disconnect();
      resizeObserver.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      sceneRefs.current.assembly?.dispose();
      canvasTex.dispose();
      controllerStickerTex.dispose();
      mirrorGeo.dispose();
      reflector.dispose();
      veilTex.dispose();
      veilMat.dispose();
      (veilMesh.geometry as THREE.BufferGeometry).dispose();
      floorGlowTex.dispose();
      floorGlowMat.dispose();
      (floorGlowPlane.geometry as THREE.BufferGeometry).dispose();
      contactShadowTex.dispose();
      (contactPlane.geometry as THREE.BufferGeometry).dispose();
      (contactPlane.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const currentAmbiance = AMBIANCE_PRESETS[ambianceId];

  return (
    <div
      id="atelier-3d"
      data-testid="photonics-3d-stage"
      data-install-mode={poseId}
      data-format={formatId}
      data-pattern={visualPreset}
      data-explode={explodePercent}
      data-zone={selectedZone ?? 'none'}
      data-feet={showFeet ? 'on' : 'off'}
      data-cad={showCad ? 'on' : 'off'}
      data-hero-loaded={heroLoaded ? 'true' : 'false'}
      className="order-first lg:order-none relative h-full min-h-[420px] sm:min-h-[480px] lg:min-h-[540px] w-full overflow-hidden rounded-2xl border border-white/[0.12]"
      style={{
        background: `radial-gradient(65% 58% at 52% 62%, ${currentAmbiance.blobB}, rgba(6, 8, 12, 0.96) 72%)`,
      }}
    >
      {/* Dedicated WebGL Mount */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {webglError && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#06080C] p-6 text-center">
          <p className="font-mono-tech text-xs uppercase tracking-[0.14em] text-[var(--accent,#F59E0B)]">
            Aperçu 3D indisponible
          </p>
          <p className="mt-2 max-w-sm text-sm text-[#9CA3AF]">
            Votre navigateur a suspendu le contexte WebGL. Rechargez la page pour réactiver le simulateur PXT-RGB-K1.
          </p>
        </div>
      )}

      {/* Top HUD Bar */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 sm:top-3.5 sm:left-3.5 sm:right-3.5 z-10 flex items-start justify-between gap-2.5">
        <div className="glass-mirror-dock rounded-lg border border-white/[0.12] px-3 py-2">
          <p className="font-mono-tech text-[10px] sm:text-[11px] uppercase tracking-[0.12em] text-[var(--accent,#F59E0B)]">
            {topBadge.kicker}
          </p>
          <p className="mt-0.5 text-xs sm:text-sm font-medium text-[#F4F5F7] font-mono-tech">
            {topBadge.details}
          </p>
        </div>

        <div
          role="group"
          aria-label="Couleurs de l’arrière-plan"
          className="glass-mirror-dock pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.12] px-2 py-1.5"
        >
          {(['phase1', 'phase2', 'phase3'] as AmbianceId[]).map((id) => {
            const amb = AMBIANCE_PRESETS[id];
            const active = ambianceId === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                aria-label={amb.label}
                onClick={() => onChangeAmbiance(id)}
                className={`flex h-6 w-6 items-center justify-center rounded-full font-mono-tech text-[11px] font-semibold transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'border border-white text-[#050608]'
                    : 'border border-white/25 text-white/90 hover:border-white/70'
                }`}
                style={{
                  backgroundColor: active ? amb.swatchColor : 'rgba(255, 255, 255, 0.06)',
                }}
              >
                {amb.number}
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Bottom Control Dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-2.5 sm:bottom-3.5 z-10 flex flex-col items-center px-2.5 sm:px-3">
        <button
          type="button"
          aria-expanded={controlsOpen}
          aria-label={controlsOpen ? 'Masquer les contrôles' : 'Afficher les contrôles 3D'}
          onClick={() => setControlsOpen((v) => !v)}
          className="glass-mirror-dock pointer-events-auto mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] px-3.5 py-1 text-xs font-medium text-[#E5E7EB] hover:border-white/30 hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {controlsOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Masquer les contrôles</span>
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Afficher les contrôles 3D</span>
            </>
          )}
        </button>

        {controlsOpen && (
          <div className="glass-mirror-dock pointer-events-auto w-full max-w-[780px] rounded-xl border border-white/[0.14] p-2 flex flex-col gap-1.5">
            {/* Row 1: Pose | Format | Explode Slider */}
            <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-1">
              {/* Pose selector */}
              <div
                role="group"
                aria-label="Système de pose"
                className="flex items-center gap-0.5 rounded-lg border border-white/[0.1] bg-black/40 p-0.5 overflow-x-auto max-w-full"
              >
                {(['standing', 'wall', 'suspended', 'ceiling', 'floor'] as InstallPoseId[]).map((id) => {
                  const p = INSTALL_POSES[id];
                  const active = poseId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangePose(id)}
                      className={`rounded-md px-1.5 py-1 text-[10px] font-semibold tracking-wide transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[var(--accent,#F59E0B)] text-[#050608]'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              {/* Format selector */}
              <div
                role="group"
                aria-label="Dimensions du stand"
                className="flex items-center gap-0.5 rounded-lg border border-white/[0.1] bg-black/40 p-0.5"
              >
                {(['1x2m', '2x2m', '1x2.5m', '2x2.5m'] as LightboxFormatId[]).map((id) => {
                  const f = LIGHTBOX_FORMATS[id];
                  const active = formatId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeFormat(id)}
                      className={`rounded-md px-1.5 py-1 font-mono-tech text-[10.5px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white/[0.16] text-white'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              {/* Explode slider */}
              <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-black/30 px-2 py-1">
                <label
                  htmlFor="explode-range"
                  className="text-[10.5px] text-[#9CA3AF] whitespace-nowrap"
                >
                  Éclaté
                </label>
                <input
                  id="explode-range"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={explodePercent}
                  onChange={(e) => onChangeExplode(Number(e.target.value))}
                  className="pixia-slider w-12 sm:w-14"
                />
                <span className="font-mono-tech text-[10.5px] text-[#E5E7EB] w-7 text-right">
                  {explodePercent}%
                </span>
              </div>
            </div>

            {/* Row 2: Camera | Visual Preset | RGB Anim | Feet | Shelf | CAD | Reset */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
              {/* Camera views */}
              <div
                role="group"
                aria-label="Angles de caméra"
                className="flex items-center gap-0.5 rounded-lg border border-white/[0.1] bg-black/40 p-0.5"
              >
                {(
                  [
                    { id: 'threeQuarter', label: '3/4' },
                    { id: 'front', label: 'Face' },
                    { id: 'profile', label: 'Profil' },
                    { id: 'back', label: 'Dos' },
                  ] as Array<{ id: CameraPresetId; label: string }>
                ).map((cam) => {
                  const active = cameraPreset === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectCameraPreset(cam.id)}
                      className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'border border-white/40 bg-white/[0.1] text-white'
                          : 'border border-transparent text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {cam.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 flex-wrap sm:flex-nowrap">
                {/* Visual Preset Selector */}
                {!pose.isColorOnlySurface && formatId === '2x2m' ? (
                  <div
                    aria-label="Visuel duo Parfum et Azur"
                    className="rounded-md border border-white/[0.14] bg-[#0B0D13] px-2 py-1 text-[11px] font-medium text-[var(--accent,#FCD34D)] whitespace-nowrap"
                  >
                    Duo · Parfum + Azur
                  </div>
                ) : (
                  <select
                    aria-label="Visuel et programme RGB"
                    value={visualPreset}
                    onChange={(e) => onChangeVisualPreset(e.target.value as VisualPresetId)}
                    className="rounded-md border border-white/[0.14] bg-[#0B0D13] px-2 py-1 text-[11px] font-medium text-[#E5E7EB] outline-none focus-visible:border-[var(--accent,#F59E0B)] cursor-pointer"
                  >
                    {VISUAL_PRESETS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {pose.isColorOnlySurface ? v.lightLabel : v.label}
                      </option>
                    ))}
                  </select>
                )}

                {/* RGB Animation toggle */}
                <button
                  type="button"
                  aria-pressed={animateRgb}
                  onClick={onToggleAnimateRgb}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    animateRgb
                      ? 'border border-[var(--accent,#F59E0B)]/50 bg-[var(--accent,#F59E0B)]/15 text-[var(--accent,#FCD34D)]'
                      : 'border border-white/[0.14] bg-white/[0.04] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  Anim. RGB
                </button>

                {/* Feet toggle */}
                <button
                  type="button"
                  aria-pressed={poseId === 'standing' && showFeet}
                  onClick={onToggleFeet}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    poseId === 'standing' && showFeet
                      ? 'bg-[var(--accent,#F59E0B)] text-[#050608] font-semibold'
                      : 'border border-white/[0.14] bg-white/[0.04] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  Pieds
                </button>

                {/* Utility Shelf toggle (PDF p.6 & p.11) */}
                <button
                  type="button"
                  disabled={pose.isColorOnlySurface}
                  aria-pressed={!pose.isColorOnlySurface && showShelf}
                  onClick={onToggleShelf}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    pose.isColorOnlySurface
                      ? 'border border-white/[0.08] bg-white/[0.02] text-[#52525B] cursor-not-allowed'
                      : showShelf
                        ? 'border border-[var(--accent,#F59E0B)]/50 bg-[var(--accent,#F59E0B)]/15 text-[var(--accent,#FCD34D)] cursor-pointer'
                        : 'border border-white/[0.14] bg-white/[0.04] text-[#9CA3AF] hover:text-white cursor-pointer'
                  }`}
                >
                  Étagère
                </button>

                {/* CAD Wireframe toggle */}
                <button
                  type="button"
                  aria-pressed={showCad}
                  onClick={onToggleCad}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    showCad
                      ? 'border border-[var(--accent,#F59E0B)]/50 bg-[var(--accent,#F59E0B)]/15 text-[var(--accent,#FCD34D)]'
                      : 'border border-white/[0.14] bg-white/[0.04] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  Tracé CAO
                </button>

                {/* Reset camera */}
                <button
                  type="button"
                  aria-label="Réinitialiser la caméra 3D"
                  onClick={onResetCamera}
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.14] bg-white/[0.04] text-[#9CA3AF] hover:border-white/30 hover:text-white transition-colors duration-150 cursor-pointer shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
