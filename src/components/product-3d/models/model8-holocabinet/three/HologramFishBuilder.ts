import * as THREE from 'three';
import { DEFAULT_HOLO_VIDEO_URL } from '../data/productSpecifications';
import type { HologramSettings } from '../types/configurator';

export interface HologramFishRig {
  root: THREE.Group;
  proceduralFishRoot: THREE.Group;
  videoPlaneGroup: THREE.Group;
  syncSource: (settings: HologramSettings) => void;
  update: (
    elapsed: number,
    visibility: number,
    settings: HologramSettings,
    isPaused?: boolean,
    isMultiMatrix?: boolean
  ) => void;
  dispose: () => void;
}

const COMMON_SWIM_GLSL = `
  uniform float uTime;
  vec3 applySwimWave(vec3 pos, float spineStart, float ampScale) {
    float tNorm = clamp((spineStart - pos.x) / 0.36, 0.0, 1.4);
    float wave = sin(pos.x * 13.0 + uTime * 3.8) * (0.012 + tNorm * tNorm * 0.038) * ampScale;
    float secondary = cos(pos.y * 16.0 - uTime * 4.4) * (tNorm * 0.01) * ampScale;
    pos.z += wave + secondary;
    return pos;
  }
`;

function createSculptedBettaBodyGeometry(): THREE.BufferGeometry {
  const segX = 36;
  const segTheta = 24;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ix = 0; ix <= segX; ix++) {
    const u = ix / segX;
    const x = THREE.MathUtils.lerp(0.13, -0.14, u);

    let ry: number;
    let rz: number;
    if (u < 0.28) {
      const k = u / 0.28;
      const s = Math.sin(k * Math.PI * 0.5);
      ry = 0.004 + 0.044 * Math.pow(s, 0.72);
      rz = 0.003 + 0.024 * Math.pow(s, 0.72);
    } else {
      const k = (u - 0.28) / 0.72;
      ry = 0.048 * Math.pow(1 - k * 0.76, 1.15);
      rz = 0.027 * Math.pow(1 - k * 0.84, 1.35);
    }
    const yOffset = Math.sin(u * Math.PI) * 0.008;

    for (let it = 0; it <= segTheta; it++) {
      const v = it / segTheta;
      const theta = v * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const py = yOffset + sinT * ry;
      const pz = cosT * rz;

      positions.push(x, py, pz);

      const n = new THREE.Vector3(
        0.15 * (0.5 - u),
        sinT / Math.max(ry, 0.005),
        cosT / Math.max(rz, 0.005)
      ).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(u, v);
    }
  }

  for (let ix = 0; ix < segX; ix++) {
    for (let it = 0; it < segTheta; it++) {
      const a = ix * (segTheta + 1) + it;
      const b = a + segTheta + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createOrganicFinGeometry(
  rootFn: (u: number) => THREE.Vector3,
  tipFn: (u: number) => THREE.Vector3,
  segU = 34,
  segV = 14
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    const pRoot = rootFn(u);
    const pTip = tipFn(u);
    const scallop = 1.0 + 0.065 * Math.sin(u * Math.PI * 7.0) + 0.03 * Math.cos(u * Math.PI * 13.0);

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const p = new THREE.Vector3().lerpVectors(pRoot, pTip, v * (v > 0.5 ? scallop : 1.0));
      p.z += Math.sin(u * Math.PI * 3.0) * v * 0.012;
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * (segV + 1) + iv;
      const b = a + segV + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createCurvedHoloPlaneGeometry(width: number, height: number, curveDepth = 0.035): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 24, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const normX = x / (width * 0.5);
    pos.setZ(i, (1 - normX * normX) * curveDepth);
  }
  geo.computeVertexNormals();
  return geo;
}

function createBettaBodyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uBrightness: { value: 1 },
      uGlow: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      ${COMMON_SWIM_GLSL}
      void main() {
        vUv = uv;
        vec3 p = applySwimWave(position, 0.13, 0.72);
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uBrightness;
      uniform float uGlow;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), viewDir)), 1.9);

        vec3 cyanCol = vec3(0.05, 0.85, 1.0);
        vec3 cobaltCol = vec3(0.12, 0.36, 0.96);
        vec3 violetCol = vec3(0.68, 0.32, 0.98);

        float scales = sin(vUv.x * 95.0) * sin(vUv.y * 55.0) * 0.5 + 0.5;
        float sparkles = smoothstep(0.955, 1.0, hash21(floor(vUv * vec2(52.0, 26.0)) + floor(uTime * 1.4) * 0.01));

        vec3 baseCol = mix(cyanCol, cobaltCol, smoothstep(0.1, 0.75, vUv.x));
        baseCol = mix(baseCol, violetCol, smoothstep(0.35, 0.9, vUv.x) * 0.45 + (1.0 - abs(vUv.y - 0.5) * 2.0) * 0.2);
        baseCol += vec3(0.15, 0.55, 0.85) * scales * 0.25;
        baseCol += vec3(0.65, 0.95, 1.0) * (fresnel * (0.85 + 0.55 * uGlow) + sparkles * 0.85);

        float alpha = uOpacity * (0.48 + fresnel * 0.48);
        gl_FragColor = vec4(baseCol * uBrightness, clamp(alpha, 0.0, 0.95));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function createBettaFinMaterial(violetWeight = 0.5, waveAmp = 1.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uBrightness: { value: 1 },
      uGlow: { value: 1 },
      uVioletWeight: { value: violetWeight },
      uWaveAmp: { value: waveAmp },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      uniform float uWaveAmp;
      ${COMMON_SWIM_GLSL}
      void main() {
        vUv = uv;
        vec3 p = applySwimWave(position, 0.13, uWaveAmp);
        p.z += sin(uv.x * 19.0 - uTime * 5.2 + uv.y * 4.5) * uv.y * 0.018 * uWaveAmp;
        p.y += cos(uv.x * 14.0 - uTime * 3.5) * uv.y * 0.008 * uWaveAmp;

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uBrightness;
      uniform float uGlow;
      uniform float uVioletWeight;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 41.3);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(normalize(vNormalView), viewDir)), 1.4);

        float rays = sin(vUv.x * 165.0 + sin(vUv.y * 6.0) * 1.6) * 0.5 + 0.5;
        rays = pow(rays, 1.8);

        vec3 violetRoot = vec3(0.72, 0.28, 1.0);
        vec3 deepBlue = vec3(0.08, 0.42, 0.98);
        vec3 brightCyan = vec3(0.12, 0.92, 1.0);
        vec3 edgeWhite = vec3(0.75, 0.98, 1.0);

        vec3 col = mix(violetRoot, deepBlue, smoothstep(0.05, 0.55, vUv.y));
        col = mix(col, brightCyan, smoothstep(0.45, 0.92, vUv.y));
        col = mix(col, violetRoot, (1.0 - vUv.y) * uVioletWeight * 0.55);

        float outerRim = smoothstep(0.84, 1.0, vUv.y);
        col += mix(brightCyan, edgeWhite, outerRim) * (rays * 0.48 + outerRim * 0.72 + fresnel * 0.4);

        float starCell = hash21(floor(vUv * vec2(60.0, 32.0)));
        float twinkle = sin(uTime * 3.0 + starCell * 24.0) * 0.5 + 0.5;
        float sparkles = smoothstep(0.955, 1.0, starCell) * twinkle * smoothstep(0.25, 0.9, vUv.y);
        col += vec3(0.85, 0.92, 1.0) * sparkles * (1.2 + uGlow);

        float edgeAlpha = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x) * smoothstep(1.0, 0.96, vUv.y);
        float memAlpha = (0.18 + rays * 0.28 + outerRim * 0.44 + fresnel * 0.25 + sparkles * 0.5);
        float alpha = uOpacity * edgeAlpha * memAlpha * (0.75 + 0.35 * uGlow);

        gl_FragColor = vec4(col * uBrightness, clamp(alpha, 0.0, 0.92));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function createVideoAlphaMaterial(opacityWeight = 1.0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: null },
      uOpacity: { value: 0 },
      uBrightness: { value: 1 },
      uGlow: { value: 1 },
      uLayerWeight: { value: opacityWeight },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D uMap;
      uniform float uOpacity;
      uniform float uBrightness;
      uniform float uGlow;
      uniform float uLayerWeight;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        // Combine native WebM VP9 alpha with clean black-background luma keying
        float luma = max(tex.r, max(tex.g, tex.b));
        float lumaKey = smoothstep(0.025, 0.14, luma);
        float alpha = tex.a * lumaKey * uOpacity * uLayerWeight;
        if (alpha < 0.01) discard;

        vec3 col = tex.rgb * (0.68 + 0.34 * uBrightness) * (0.88 + 0.16 * uGlow);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.97));
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}

export function buildHologramFishRig(): HologramFishRig {
  const root = new THREE.Group();
  const proceduralFishRoot = new THREE.Group();
  const fishGroup = new THREE.Group();
  proceduralFishRoot.add(fishGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Sculpted 3D Betta body (used in 'volumetric-3d' mode)
  const bodyGeo = createSculptedBettaBodyGeometry();
  const bodyMat = createBettaBodyMaterial();
  geometries.push(bodyGeo);
  materials.push(bodyMat);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.renderOrder = 26;
  fishGroup.add(bodyMesh);

  const eyeGeo = new THREE.SphereGeometry(0.0075, 12, 12);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xa5f3fc, transparent: true, opacity: 0.9 });
  geometries.push(eyeGeo);
  materials.push(eyeMat);
  for (const sz of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(0.095, 0.012, sz * 0.015);
    fishGroup.add(eye);
  }

  // 2. Dorsal Sail Fin
  const dorsalGeo = createOrganicFinGeometry(
    (u) => new THREE.Vector3(THREE.MathUtils.lerp(0.03, -0.13, u), 0.036 - u * 0.022, 0),
    (u) => {
      const x = THREE.MathUtils.lerp(0.04, -0.26, u);
      const y = 0.09 + Math.sin(u * Math.PI * 0.85) * 0.095;
      return new THREE.Vector3(x, y, 0);
    },
    34,
    14
  );
  const dorsalMat = createBettaFinMaterial(0.65, 1.05);
  geometries.push(dorsalGeo);
  materials.push(dorsalMat);
  const dorsalMesh = new THREE.Mesh(dorsalGeo, dorsalMat);
  dorsalMesh.renderOrder = 27;
  fishGroup.add(dorsalMesh);

  // 3. Doubletail Halfmoon Caudal Fin
  const caudalUpperGeo = createOrganicFinGeometry(
    (u) => new THREE.Vector3(-0.132, THREE.MathUtils.lerp(0.012, 0.0, u), 0),
    (u) => {
      const ang = THREE.MathUtils.lerp(1.05, 0.05, u);
      const rad = 0.22 + 0.035 * Math.sin(u * Math.PI);
      return new THREE.Vector3(-0.132 - Math.cos(ang) * rad, Math.sin(ang) * rad * 0.95 + 0.015, 0);
    },
    36,
    16
  );
  const caudalLowerGeo = createOrganicFinGeometry(
    (u) => new THREE.Vector3(-0.132, THREE.MathUtils.lerp(0.0, -0.012, u), 0),
    (u) => {
      const ang = THREE.MathUtils.lerp(-0.04, -1.08, u);
      const rad = 0.23 + 0.035 * Math.sin(u * Math.PI);
      return new THREE.Vector3(-0.132 - Math.cos(ang) * rad, Math.sin(ang) * rad * 0.95 - 0.015, 0);
    },
    36,
    16
  );
  const caudalMat = createBettaFinMaterial(0.45, 1.25);
  geometries.push(caudalUpperGeo, caudalLowerGeo);
  materials.push(caudalMat);

  const caudalUpperMesh = new THREE.Mesh(caudalUpperGeo, caudalMat);
  const caudalLowerMesh = new THREE.Mesh(caudalLowerGeo, caudalMat);
  caudalUpperMesh.renderOrder = 27;
  caudalLowerMesh.renderOrder = 27;
  fishGroup.add(caudalUpperMesh, caudalLowerMesh);

  // 4. Sweeping Anal / Ventral Fin
  const analGeo = createOrganicFinGeometry(
    (u) => new THREE.Vector3(THREE.MathUtils.lerp(0.02, -0.125, u), -0.032 + u * 0.018, 0),
    (u) => {
      const x = THREE.MathUtils.lerp(0.01, -0.25, u);
      const y = -0.10 - Math.sin(u * Math.PI * 0.9) * 0.075;
      return new THREE.Vector3(x, y, 0);
    },
    32,
    14
  );
  const analMat = createBettaFinMaterial(0.75, 1.12);
  geometries.push(analGeo);
  materials.push(analMat);
  const analMesh = new THREE.Mesh(analGeo, analMat);
  analMesh.renderOrder = 27;
  fishGroup.add(analMesh);

  // 5. Twin Pectoral Fins
  const pecGeo = createOrganicFinGeometry(
    (u) => new THREE.Vector3(THREE.MathUtils.lerp(0.055, 0.035, u), THREE.MathUtils.lerp(0.005, -0.015, u), 0.022),
    (u) => new THREE.Vector3(THREE.MathUtils.lerp(0.02, -0.06, u), THREE.MathUtils.lerp(0.02, -0.065, u), 0.085),
    18,
    10
  );
  const pecMat = createBettaFinMaterial(0.95, 0.85);
  geometries.push(pecGeo);
  materials.push(pecMat);

  const pecLeft = new THREE.Mesh(pecGeo, pecMat);
  pecLeft.renderOrder = 28;
  const pecRight = new THREE.Mesh(pecGeo, pecMat);
  pecRight.scale.z = -1;
  pecRight.renderOrder = 28;
  fishGroup.add(pecLeft, pecRight);
  fishGroup.scale.setScalar(1.22);

  root.add(proceduralFishRoot);

  // 6. Floating bioluminescent holographic motes
  const moteCount = 96;
  const motePositions = new Float32Array(moteCount * 3);
  const moteColors = new Float32Array(moteCount * 3);
  const c1 = new THREE.Color('#fb923c');
  const c2 = new THREE.Color('#38bdf8');
  for (let i = 0; i < moteCount; i++) {
    const a = i * 2.39996;
    const r = 0.05 + ((i * 7) % 19) * 0.011;
    motePositions[i * 3] = Math.cos(a) * r;
    motePositions[i * 3 + 1] = (((i * 13) % 100) / 100 - 0.5) * 1.15;
    motePositions[i * 3 + 2] = Math.sin(a) * 0.055;

    const mixC = i % 3 === 0 ? c2 : c1;
    moteColors[i * 3] = mixC.r;
    moteColors[i * 3 + 1] = mixC.g;
    moteColors[i * 3 + 2] = mixC.b;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeo.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
  const moteMat = new THREE.PointsMaterial({
    size: 0.011,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  geometries.push(moteGeo);
  materials.push(moteMat);
  const motePoints = new THREE.Points(moteGeo, moteMat);
  motePoints.renderOrder = 25;
  root.add(motePoints);

  // ------------------------------------------------------------------
  // Real Looping Video with Alpha Transparency (Portrait 9:16 default for Koi video, auto-adapts to custom uploads)
  // ------------------------------------------------------------------
  const videoPlaneGroup = new THREE.Group();
  const basePlaneWidth = 0.62;
  const basePlaneHeight = 1.10;
  const videoFrontGeo = createCurvedHoloPlaneGeometry(basePlaneWidth, basePlaneHeight, 0.04);
  const videoHaloGeo = createCurvedHoloPlaneGeometry(basePlaneWidth * 1.04, basePlaneHeight * 1.04, 0.025);
  const videoMat = createVideoAlphaMaterial(1.0);
  const videoHaloMat = createVideoAlphaMaterial(0.18);
  videoHaloMat.blending = THREE.AdditiveBlending;
  geometries.push(videoFrontGeo, videoHaloGeo);
  materials.push(videoMat, videoHaloMat);

  const videoMesh = new THREE.Mesh(videoFrontGeo, videoMat);
  videoMesh.renderOrder = 32;
  videoPlaneGroup.add(videoMesh);

  const videoHaloMesh = new THREE.Mesh(videoHaloGeo, videoHaloMat);
  videoHaloMesh.position.z = -0.022;
  videoHaloMesh.renderOrder = 30;
  videoPlaneGroup.add(videoHaloMesh);

  videoPlaneGroup.visible = false;
  root.add(videoPlaneGroup);

  let videoEl: HTMLVideoElement | null = null;
  let videoTex: THREE.VideoTexture | null = null;
  let loadedVideoUrl: string | null = null;
  let videoAspectScaleX = 1.0;
  let videoAspectScaleY = 1.0;

  const cleanupVideo = () => {
    if (videoTex) {
      videoTex.dispose();
      videoTex = null;
    }
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
      videoEl = null;
    }
    loadedVideoUrl = null;
    videoMat.uniforms.uMap.value = null;
    videoHaloMat.uniforms.uMap.value = null;
  };

  const loadVideoUrl = (url: string) => {
    if (loadedVideoUrl === url && videoEl) {
      videoPlaneGroup.visible = true;
      proceduralFishRoot.visible = false;
      return;
    }
    cleanupVideo();

    const vid = document.createElement('video');
    vid.src = url;
    vid.loop = true;
    vid.muted = true;
    vid.playsInline = true;
    vid.preload = 'auto';
    vid.crossOrigin = 'anonymous';
    vid.autoplay = true;
    vid.onloadedmetadata = () => {
      if (vid.videoWidth > 0 && vid.videoHeight > 0) {
        const aspect = vid.videoWidth / vid.videoHeight;
        // Preserve natural aspect relative to our base 0.62 x 1.10 portrait container
        const baseAspect = basePlaneWidth / basePlaneHeight;
        if (aspect > baseAspect * 1.15) {
          // Landscape video uploaded by user
          videoAspectScaleX = 1.08;
          videoAspectScaleY = (1.08 * baseAspect) / aspect;
        } else {
          videoAspectScaleX = 1.0;
          videoAspectScaleY = baseAspect / aspect;
        }
      }
    };
    vid.play().catch(() => {});

    const tex = new THREE.VideoTexture(vid);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    videoEl = vid;
    videoTex = tex;
    loadedVideoUrl = url;
    videoMat.uniforms.uMap.value = tex;
    videoHaloMat.uniforms.uMap.value = tex;
    videoPlaneGroup.visible = true;
    proceduralFishRoot.visible = false;
  };

  const syncSource = (settings: HologramSettings) => {
    if (settings.sourceMode === 'volumetric-3d') {
      videoPlaneGroup.visible = false;
      proceduralFishRoot.visible = true;
      if (videoEl) videoEl.pause();
      return;
    }

    const url =
      settings.sourceMode === 'custom-video' && settings.customVideoUrl
        ? settings.customVideoUrl
        : DEFAULT_HOLO_VIDEO_URL;
    loadVideoUrl(url);
  };

  const update = (
    elapsed: number,
    visibility: number,
    settings: HologramSettings,
    isPaused = false,
    isMultiMatrix = false
  ) => {
    const effectiveVis = settings.visible ? visibility : 0;
    root.visible = effectiveVis > 0.005;

    if (!root.visible) {
      if (videoEl && !videoEl.paused) {
        videoEl.pause();
        videoEl.currentTime = 0;
      }
      return;
    }

    const brightnessScale = 0.35 + (settings.brightness / 100) * 1.85;
    const glowScale = settings.lightEffectsEnabled ? 0.35 + (settings.glowIntensity / 100) * 1.95 : 0.05;

    root.rotation.y = THREE.MathUtils.degToRad(settings.angleOffsetDeg);
    motePoints.rotation.y = elapsed * 0.14;
    moteMat.opacity = effectiveVis * (settings.lightEffectsEnabled ? 0.8 * (settings.glowIntensity / 100) : 0.14);

    if (settings.sourceMode !== 'volumetric-3d' && videoTex && videoPlaneGroup.visible) {
      videoMat.uniforms.uOpacity.value = effectiveVis;
      videoMat.uniforms.uBrightness.value = brightnessScale;
      videoMat.uniforms.uGlow.value = glowScale;

      videoHaloMat.uniforms.uOpacity.value = effectiveVis;
      videoHaloMat.uniforms.uBrightness.value = brightnessScale * 0.85;
      videoHaloMat.uniforms.uGlow.value = glowScale;

      if (isMultiMatrix) {
        // Grand Box mode: LARGER fish flying across ALL columns of the multi-fan matrix!
        const matrixScale = 1.28;
        videoPlaneGroup.scale.set(
          videoAspectScaleX * matrixScale,
          videoAspectScaleY * matrixScale,
          matrixScale
        );
        videoPlaneGroup.position.x = Math.sin(elapsed * 0.45) * 0.92;
        videoPlaneGroup.position.y = Math.sin(elapsed * 0.82) * 0.11;
        videoPlaneGroup.rotation.y = Math.sin(elapsed * 0.45) * 0.28 + Math.cos(elapsed * 0.9) * 0.08;
        videoPlaneGroup.rotation.z = -Math.cos(elapsed * 0.45) * 0.07;
      } else {
        videoPlaneGroup.scale.set(videoAspectScaleX, videoAspectScaleY, 1.0);
        videoPlaneGroup.position.x = Math.sin(elapsed * 0.5) * 0.035;
        videoPlaneGroup.position.y = Math.sin(elapsed * 0.82) * 0.06;
        videoPlaneGroup.rotation.y = Math.sin(elapsed * 0.42) * 0.18;
        videoPlaneGroup.rotation.z = 0;
      }

      if (videoEl) {
        if (isPaused) {
          if (!videoEl.paused) videoEl.pause();
        } else if (videoEl.paused) {
          videoEl.play().catch(() => {});
        }
      }
      return;
    }

    // Continuous 3D swimming figure-8 trajectory for volumetric-3d mode
    const t = elapsed * 0.55;
    const xAmp = isMultiMatrix ? 1.05 : 0.115;
    const x = Math.sin(t * (isMultiMatrix ? 0.8 : 1.0)) * xAmp;
    const y = Math.sin(t * 0.72) * (isMultiMatrix ? 0.28 : 0.22) + Math.cos(t * 1.45) * 0.04;
    const z = Math.sin(t * 2.0) * 0.045;

    const dx = Math.cos(t * (isMultiMatrix ? 0.8 : 1.0)) * xAmp;
    const dy = Math.cos(t * 0.72) * 0.22 * 0.72;
    const dz = Math.cos(t * 2.0) * 0.045 * 2.0;

    fishGroup.scale.setScalar(isMultiMatrix ? 2.25 : 1.22);
    fishGroup.position.set(x, y, z);
    const headingYaw = Math.atan2(-dz, dx);
    fishGroup.rotation.y = headingYaw + Math.sin(elapsed * 0.35) * 0.25;
    fishGroup.rotation.z = THREE.MathUtils.clamp(dy * 1.15, -0.35, 0.35);
    fishGroup.rotation.x = Math.sin(t * 1.5) * 0.12;

    const shaderMats = [bodyMat, dorsalMat, caudalMat, analMat, pecMat];
    for (const mat of shaderMats) {
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uOpacity.value = effectiveVis;
      mat.uniforms.uBrightness.value = brightnessScale;
      mat.uniforms.uGlow.value = glowScale;
    }
    eyeMat.opacity = effectiveVis * 0.92;
  };

  const dispose = () => {
    cleanupVideo();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return {
    root,
    proceduralFishRoot,
    videoPlaneGroup,
    syncSource,
    update,
    dispose,
  };
}
