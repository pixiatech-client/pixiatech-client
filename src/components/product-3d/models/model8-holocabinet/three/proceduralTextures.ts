import * as THREE from 'three';

/**
 * Generates a tileable brushed anodized metal bump/roughness canvas texture.
 */
export function createBrushedMetalTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random brushed streaks
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 900; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 24 + rand() * 90;
    const v = Math.floor(95 + rand() * 65);
    ctx.strokeStyle = `rgba(${v},${v},${v},0.28)`;
    ctx.lineWidth = 0.7 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 4);
  return tex;
}

/**
 * Generates a high-density LED strip color texture for a single holographic fan arm.
 * Represents precision micro-LED diodes mounted along the 615mm rotor arm.
 */
export function createLedStripTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 32;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Dark PCB substrate
  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(0, 0, width, height);

  // Copper trace lines
  ctx.fillStyle = '#242933';
  ctx.fillRect(0, 4, width, 2);
  ctx.fillRect(0, height - 6, width, 2);

  // Micro-LED packages along the blade (approx 90 visible diode nodes per strip)
  const count = 90;
  const pad = 10;
  const step = (width - pad * 2) / count;
  for (let i = 0; i < count; i++) {
    const x = pad + i * step;
    // SMD LED housing
    ctx.fillStyle = '#1b1f26';
    ctx.fillRect(x - 1.5, 9, 3.5, 14);
    // Phosphor / emitter lens
    ctx.fillStyle = i % 3 === 0 ? '#7ae4ff' : '#d6e6f5';
    ctx.fillRect(x - 0.8, 11, 2, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Generates a soft radial contact shadow texture for grounding cabinets on the studio floor.
 */
export function createContactShadowTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.82)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.8, 'rgba(0, 0, 0, 0.1)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Generates a subtle studio floor grid / brushed dark slate texture.
 */
export function createStudioFloorTexture(size = 512): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0a0c0f';
  ctx.fillRect(0, 0, size, size);

  // Very subtle architectural studio tile seams
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.lineWidth = 1;
  const step = size / 4;
  for (let i = 0; i <= 4; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

/**
 * Generates a crisp transparent texture featuring the user's Pixiatech circular badge
 * (/assets/aistudio/favicon_f9979c15.png) and centered white geometric PIXIATECH wordmark.
 */
export function createPixiatechLogoTexture(onLoaded?: () => void): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const drawLockup = (badgeImg: HTMLImageElement | null) => {
    ctx.clearRect(0, 0, w, h);

    // Measure centered horizontal lockup: [circular badge 160px] + [gap 38px] + [wordmark ~632px] = 830px -> startX = 97
    const iconRadius = 80;
    const iconCx = 97 + iconRadius; // 177
    const cy = 128;

    ctx.save();
    ctx.beginPath();
    ctx.arc(iconCx, cy, iconRadius, 0, Math.PI * 2);
    ctx.clip();

    if (badgeImg && badgeImg.naturalWidth > 0) {
      // Scale slightly larger (1.12x) to crop out the faint outer white rim of the source PNG
      const drawSize = iconRadius * 2 * 1.12;
      ctx.drawImage(
        badgeImg,
        iconCx - drawSize / 2,
        cy - drawSize / 2,
        drawSize,
        drawSize
      );
    } else {
      const ringGrad = ctx.createLinearGradient(
        iconCx - iconRadius,
        cy - iconRadius,
        iconCx + iconRadius,
        cy + iconRadius
      );
      ringGrad.addColorStop(0, '#a8559e');
      ringGrad.addColorStop(0.55, '#6b7fd7');
      ringGrad.addColorStop(1, '#38bdf8');
      ctx.fillStyle = '#0c0f16';
      ctx.fillRect(iconCx - iconRadius, cy - iconRadius, iconRadius * 2, iconRadius * 2);
      ctx.lineWidth = 16;
      ctx.strokeStyle = ringGrad;
      ctx.beginPath();
      ctx.arc(iconCx, cy, iconRadius - 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Crisp geometric white wordmark PIXIATECH centered vertically next to badge
    ctx.save();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 92px "Outfit", "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const letters = 'PIXIATECH'.split('');
    let cursorX = 326;
    const spacing = 70;
    for (const ch of letters) {
      ctx.fillText(ch, cursorX, cy + 4);
      cursorX += spacing;
    }
    ctx.restore();

    tex.needsUpdate = true;
  };

  drawLockup(null);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    drawLockup(img);
    onLoaded?.();
  };
  img.src = '/product-3d/model8-holocabinet/assets/aistudio/favicon_f9979c15.png';

  return tex;
}

/**
 * Custom ShaderMaterial for realistic high-RPM holographic fan persistence-of-vision motion blur.
 */
export function createFanMotionBlurMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBlurOpacity: { value: 0 },
      uSpeed: { value: 0 },
      uAccentColor: { value: new THREE.Color('#38bdf8') },
      uWarmColor: { value: new THREE.Color('') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uBlurOpacity;
      uniform float uSpeed;
      uniform vec3 uAccentColor;
      uniform vec3 uWarmColor;

      void main() {
        float r = length(vUv);
        if (r > 1.0 || r < 0.14) discard;

        float angle = atan(vUv.y, vUv.x);
        // 4 blade sweep streaks rotating rapidly
        float sweep = sin(angle * 4.0 - uTime * (18.0 + uSpeed * 42.0)) * 0.5 + 0.5;
        float fineRings = sin(r * 58.0) * 0.5 + 0.5;

        // Subtle aerodynamic disc haze + LED persistence arcs
        float edgeFade = smoothstep(1.0, 0.91, r) * smoothstep(0.14, 0.22, r);
        float rimGlow = smoothstep(0.82, 0.96, r) * smoothstep(1.0, 0.95, r);

        vec3 baseCol = mix(vec3(0.28, 0.34, 0.42), uAccentColor, fineRings * 0.38 + rimGlow * 0.5);
        baseCol = mix(baseCol, uWarmColor, rimGlow * 0.15);

        float alpha = edgeFade * uBlurOpacity * (0.09 + 0.11 * sweep + 0.08 * fineRings * uSpeed);
        gl_FragColor = vec4(baseCol, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}
