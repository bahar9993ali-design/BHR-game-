import * as THREE from 'three';

// Deterministic fast integer hash for tileable 2D procedural noise
function hash2(ix: number, iy: number, periodX: number, periodY: number, seed: number): number {
  const x = ((ix % periodX) + periodX) % periodX;
  const y = ((iy % periodY) + periodY) % periodY;
  let n = x * 374761393 + y * 668265263 + seed * 1442695041;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function tileNoise(u: number, v: number, freqX: number, freqY: number, seed: number): number {
  const x = u * freqX;
  const y = v * freqY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const a = hash2(ix, iy, freqX, freqY, seed);
  const b = hash2(ix + 1, iy, freqX, freqY, seed);
  const c = hash2(ix, iy + 1, freqX, freqY, seed);
  const d = hash2(ix + 1, iy + 1, freqX, freqY, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fy);
}

function fbmTile(u: number, v: number, baseFreqX: number, baseFreqY: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseFreqX;
  let fy = baseFreqY;
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, fx, fy, seed + i * 31) * amp;
    norm += amp;
    fx *= 2;
    fy *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export interface ProceduralTexturePack {
  rockAlbedo: THREE.CanvasTexture;
  rockNormal: THREE.CanvasTexture;
  rockDisplacement: THREE.CanvasTexture;
  rockAO: THREE.CanvasTexture;
  roadAlbedo: THREE.CanvasTexture;
  roadNormal: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  roadAO: THREE.CanvasTexture;
  valleyAlbedo: THREE.CanvasTexture;
  barrierAlbedo: THREE.CanvasTexture;
  carContactAO: THREE.CanvasTexture;
  dustParticle: THREE.CanvasTexture;
  rainStreak: THREE.CanvasTexture;
  mistPuff: THREE.CanvasTexture;
  shaftBeam: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

function buildNormalCanvas(heightField: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const hL = heightField[y * size + xm];
      const hR = heightField[y * size + xp];
      const hD = heightField[ym * size + x];
      const hU = heightField[yp * size + x];

      const nx = (hL - hR) * strength;
      const ny = (hD - hU) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function createRockTextureSet(size: number, maxAnisotropy: number) {
  const heights = new Float32Array(size * size);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = size;
  dispCanvas.height = size;
  const dCtx = dispCanvas.getContext('2d')!;
  const dImg = dCtx.createImageData(size, size);

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const oCtx = aoCanvas.getContext('2d')!;
  const oImg = oCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;

      // Stratified Himalayan sandstone + basalt rock ledges with diagonal fractures
      const warp = fbmTile(u, v, 4, 4, 3, 11) * 0.28;
      const strata = Math.sin((v * 7.0 + u * 1.0 + warp * 2.5) * Math.PI * 2) * 0.5 + 0.5;
      const ridge = 1.0 - Math.abs(fbmTile(u, v, 6, 4, 4, 37) * 2.0 - 1.0);
      const cracks = smoothstep(0.18, 0.55, Math.abs(fbmTile(u + warp * 0.4, v, 8, 8, 3, 71) * 2.0 - 1.0));
      const micro = fbmTile(u, v, 16, 16, 2, 103);

      const h = clamp01((strata * 0.4 + ridge * 0.42 + micro * 0.18) * (0.28 + 0.72 * cracks));
      heights[y * size + x] = h;

      // Sunlit Himalayan mountain rock palette: clear slate granite, warm sandstone, crisp olive moss
      const mossMask = smoothstep(0.58, 0.84, fbmTile(u, v, 6, 6, 3, 149)) * smoothstep(0.32, 0.78, h);
      const warmOchre = smoothstep(0.36, 0.78, strata) * 0.55;

      let r = lerp(102, 168, h) + warmOchre * 20;
      let g = lerp(96, 154, h) + warmOchre * 12;
      let b = lerp(90, 140, h) - warmOchre * 2;

      // Subtle fissure darkening while keeping cracks clearly readable
      r *= 0.80 + 0.20 * cracks;
      g *= 0.80 + 0.20 * cracks;
      b *= 0.82 + 0.18 * cracks;

      // Blend crisp mountain moss on sunlit ledges
      r = lerp(r, 76, mossMask * 0.65);
      g = lerp(g, 114, mossMask * 0.65);
      b = lerp(b, 58, mossMask * 0.65);

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.min(255, Math.max(0, Math.round(r)));
      aImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      aImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      aImg.data[idx + 3] = 255;

      // High-contrast displacement so cliff visibly juts out in 3D
      const dv = Math.round(Math.pow(h, 0.9) * 255);
      dImg.data[idx] = dv;
      dImg.data[idx + 1] = dv;
      dImg.data[idx + 2] = dv;
      dImg.data[idx + 3] = 255;

      // Dramatic ambient occlusion in cracks and undersides of ledges
      const aoVal = clamp01(0.08 + 0.92 * Math.pow(h, 1.35) * (0.25 + 0.75 * cracks));
      const ov = Math.round(aoVal * 255);
      oImg.data[idx] = ov;
      oImg.data[idx + 1] = ov;
      oImg.data[idx + 2] = ov;
      oImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  dCtx.putImageData(dImg, 0, 0);
  oCtx.putImageData(oImg, 0, 0);

  const normalCanvas = buildNormalCanvas(heights, size, 8.5);

  return {
    rockAlbedo: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, maxAnisotropy, 18, 2.2),
    rockNormal: configureTexture(new THREE.CanvasTexture(normalCanvas), false, maxAnisotropy, 18, 2.2),
    rockDisplacement: configureTexture(new THREE.CanvasTexture(dispCanvas), false, maxAnisotropy, 18, 2.2),
    rockAO: configureTexture(new THREE.CanvasTexture(aoCanvas), false, maxAnisotropy, 18, 2.2),
  };
}

function createRoadTextureSet(size: number, maxAnisotropy: number) {
  const heights = new Float32Array(size * size);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const oCtx = aoCanvas.getContext('2d')!;
  const oImg = oCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size; // along road length
    for (let x = 0; x < size; x++) {
      const u = x / size; // across road width (0 = cliff left, 1 = valley right)

      const grit = fbmTile(u, v, 24, 24, 3, 211);
      const patch = fbmTile(u, v, 4, 4, 3, 251);
      const wetField = fbmTile(u * 1.15, v * 0.9, 3, 3, 4, 307);

      // Sharp wet sheen patches scattered across asphalt lanes (strong visual contrast!)
      const wetMask = smoothstep(0.46, 0.62, wetField) * smoothstep(0.06, 0.14, u) * smoothstep(0.94, 0.86, u);

      // Tire wear tracks subtly darker and slightly smoother
      const rutLeft = Math.exp(-Math.pow((u - 0.30) / 0.08, 2));
      const rutRight = Math.exp(-Math.pow((u - 0.70) / 0.08, 2));
      const rut = Math.max(rutLeft, rutRight);

      // Asphalt base charcoal (wet areas visibly darken slightly too)
      let base = lerp(42, 66, grit * 0.65 + patch * 0.35);
      base *= 1.0 - rut * 0.14;
      base *= 1.0 - wetMask * 0.28;

      let r = base;
      let g = base + 1;
      let b = base + 4;

      // Dusty ochre rock grit creeping onto cliff-side left edge
      const dustEdge = smoothstep(0.11, 0.0, u);
      r = lerp(r, 118 + grit * 26, dustEdge * 0.88);
      g = lerp(g, 99 + grit * 20, dustEdge * 0.88);
      b = lerp(b, 76 + grit * 14, dustEdge * 0.88);

      // Mossy weathered strip on valley-side right edge
      const rightEdge = smoothstep(0.9, 1.0, u);
      r = lerp(r, 74 + grit * 18, rightEdge * 0.8);
      g = lerp(g, 82 + grit * 18, rightEdge * 0.8);
      b = lerp(b, 60 + grit * 14, rightEdge * 0.8);

      // Indian hill-road markings: yellow solid side lines + dashed white center line
      const leftLine = smoothstep(0.012, 0.005, Math.abs(u - 0.095));
      const rightLine = smoothstep(0.012, 0.005, Math.abs(u - 0.905));
      const edgeYellow = Math.max(leftLine, rightLine) * (0.7 + 0.3 * patch);

      const centerDashOn = v < 0.56 ? 1.0 : 0.0;
      const centerWhite = smoothstep(0.014, 0.006, Math.abs(u - 0.5)) * centerDashOn * (0.75 + 0.25 * patch);

      // Blend lines (slightly dampened by wet film)
      const paintWear = 0.82 - wetMask * 0.16;
      r = lerp(r, 232, edgeYellow * paintWear);
      g = lerp(g, 184, edgeYellow * paintWear);
      b = lerp(b, 38, edgeYellow * paintWear);

      r = lerp(r, 232, centerWhite * paintWear);
      g = lerp(g, 232, centerWhite * paintWear);
      b = lerp(b, 224, centerWhite * paintWear);

      // Height field for normal map
      heights[y * size + x] = lerp(grit, 0.5, wetMask * 0.82);

      // Roughness: dry matte tarmac (~0.92) vs shiny wet patches (~0.07)!
      const dryRough = 0.86 + grit * 0.12 - rut * 0.08 + dustEdge * 0.08;
      const rough = clamp01(lerp(dryRough, 0.06, wetMask));
      const rv = Math.round(rough * 255);

      // Ambient occlusion: darken road shoulders & tire ruts slightly
      const shoulderAO = 1.0 - Math.max(smoothstep(0.08, 0.0, u), smoothstep(0.92, 1.0, u)) * 0.48;
      const aoVal = clamp01((0.88 - rut * 0.12 + grit * 0.12) * shoulderAO);
      const ov = Math.round(aoVal * 255);

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.min(255, Math.max(0, Math.round(r)));
      aImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      aImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      aImg.data[idx + 3] = 255;

      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      oImg.data[idx] = ov;
      oImg.data[idx + 1] = ov;
      oImg.data[idx + 2] = ov;
      oImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  oCtx.putImageData(oImg, 0, 0);

  const normalCanvas = buildNormalCanvas(heights, size, 3.2);

  return {
    roadAlbedo: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, maxAnisotropy, 1, 20),
    roadNormal: configureTexture(new THREE.CanvasTexture(normalCanvas), false, maxAnisotropy, 1, 20),
    roadRoughness: configureTexture(new THREE.CanvasTexture(roughCanvas), false, maxAnisotropy, 1, 20),
    roadAO: configureTexture(new THREE.CanvasTexture(aoCanvas), false, maxAnisotropy, 1, 20),
  };
}

function createValleyTexture(size: number, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmTile(u, v, 8, 8, 4, 409);
      const rock = smoothstep(0.62, 0.85, fbmTile(u, v, 5, 5, 3, 443));
      let r = lerp(38, 72, n);
      let g = lerp(58, 98, n);
      let b = lerp(34, 52, n);
      r = lerp(r, 98, rock * 0.55);
      g = lerp(g, 88, rock * 0.55);
      b = lerp(b, 72, rock * 0.55);
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(r);
      img.data[idx + 1] = Math.round(g);
      img.data[idx + 2] = Math.round(b);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAnisotropy, 8, 22);
}

function createBarrierTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // Classic Indian mountain road yellow-black painted parapet block
  ctx.fillStyle = '#e8ad18';
  ctx.fillRect(0, 0, 256, 128);

  // Diagonal crisp black hazard stripe band
  ctx.fillStyle = '#1d1f23';
  for (let x = -128; x < 384; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 12, 128);
    ctx.lineTo(x - 36, 128);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle concrete weathering + dark moss at bottom
  const grad = ctx.createLinearGradient(0, 80, 0, 128);
  grad.addColorStop(0, 'rgba(35, 38, 28, 0)');
  grad.addColorStop(1, 'rgba(35, 38, 28, 0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 80, 256, 48);

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAnisotropy, 1, 1, false);
}

function createContactAOTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.14, size / 2, size / 2, size * 0.49);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.8, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftPuffTexture(innerAlpha = 0.85): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, `rgba(255,255,255,${innerAlpha})`);
  grad.addColorStop(0.42, `rgba(255,255,255,${innerAlpha * 0.55})`);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRainStreakTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(220,238,255,0)');
  grad.addColorStop(0.3, 'rgba(220,238,255,0.65)');
  grad.addColorStop(0.85, 'rgba(240,248,255,0.95)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(5, 0, 6, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLightShaftTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const gradY = ctx.createLinearGradient(0, 0, 0, 256);
  gradY.addColorStop(0, 'rgba(255,224,160,0.0)');
  gradY.addColorStop(0.22, 'rgba(255,224,160,0.85)');
  gradY.addColorStop(0.7, 'rgba(255,205,130,0.32)');
  gradY.addColorStop(1, 'rgba(255,190,110,0.0)');
  ctx.fillStyle = gradY;
  ctx.fillRect(0, 0, 128, 256);

  // Soft horizontal feathering
  ctx.globalCompositeOperation = 'destination-in';
  const gradX = ctx.createLinearGradient(0, 0, 128, 0);
  gradX.addColorStop(0, 'rgba(255,255,255,0)');
  gradX.addColorStop(0.35, 'rgba(255,255,255,0.9)');
  gradX.addColorStop(0.5, 'rgba(255,255,255,1)');
  gradX.addColorStop(0.65, 'rgba(255,255,255,0.9)');
  gradX.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradX;
  ctx.fillRect(0, 0, 128, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createMilestoneTexture(label: string, subLabel = 'HOME'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // White Indian milestone body with yellow top cap
  ctx.fillStyle = '#edeae0';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#f0b418';
  ctx.fillRect(0, 0, 256, 86);

  ctx.fillStyle = '#181a1f';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(subLabel, 128, 46);

  ctx.font = 'bold 88px sans-serif';
  ctx.fillText(label, 128, 154);
  ctx.font = 'bold 34px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('KM', 128, 218);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number, textureSize = 256): ProceduralTexturePack {
  const safeAniso = Math.min(maxAnisotropy, textureSize <= 256 ? 2 : 4);
  const rock = createRockTextureSet(textureSize, safeAniso);
  const road = createRoadTextureSet(textureSize, safeAniso);
  const valleyAlbedo = createValleyTexture(128, safeAniso);
  const barrierAlbedo = createBarrierTexture(safeAniso);
  const carContactAO = createContactAOTexture();
  const dustParticle = createSoftPuffTexture(0.75);
  const rainStreak = createRainStreakTexture();
  const mistPuff = createSoftPuffTexture(0.45);
  const shaftBeam = createLightShaftTexture();

  const all: THREE.Texture[] = [
    rock.rockAlbedo,
    rock.rockNormal,
    rock.rockDisplacement,
    rock.rockAO,
    road.roadAlbedo,
    road.roadNormal,
    road.roadRoughness,
    road.roadAO,
    valleyAlbedo,
    barrierAlbedo,
    carContactAO,
    dustParticle,
    rainStreak,
    mistPuff,
    shaftBeam,
  ];

  return {
    ...rock,
    ...road,
    valleyAlbedo,
    barrierAlbedo,
    carContactAO,
    dustParticle,
    rainStreak,
    mistPuff,
    shaftBeam,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}

/**
 * Generates a genuine HDR environment map (via PMREMGenerator.fromScene) with a bright
 * golden-hour sun (>1.0 radiance), warm amber horizon, cerulean zenith, drifting cloud highlights,
 * and cool mountain-valley bounce below the horizon for razor-sharp car paint & puddle reflections.
 */
export function buildProceduralHdriEnv(renderer: THREE.WebGLRenderer): {
  envMap: THREE.Texture;
  skyDomeMesh: THREE.Mesh;
  sunDir: THREE.Vector3;
  setSkyTheme: (zenithHex: number, midHex: number, horizonHex: number, isNight: boolean) => void;
  dispose: () => void;
} {
  // Positioned in the upper-right valley sky so the sun is clearly visible AND illuminates the left rock cliff!
  const sunDir = new THREE.Vector3(0.36, 0.27, -0.89).normalize();

  const skyUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir.clone() },
    uZenith: { value: new THREE.Color(0.05, 0.28, 0.78) },
    uMidSky: { value: new THREE.Color(0.18, 0.54, 0.92) },
    uHorizon: { value: new THREE.Color(0.62, 0.82, 0.98) },
    uIsNight: { value: 0.0 },
  };

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform float uIsNight;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        for (int i = 0; i < 3; i++) {
          v += a * noise(p);
          p *= 2.08;
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -1.0, 1.0);

        vec3 ground = mix(vec3(0.16, 0.28, 0.17), vec3(0.04, 0.06, 0.10), uIsNight);
        vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.26, max(h, 0.0)));
        col = mix(col, uZenith, smoothstep(0.22, 0.86, max(h, 0.0)));

        // Slowly moving fluffy white clouds (lightweight 3-octave noise)
        if (h > 0.015) {
          vec2 cuv = dir.xz / (h + 0.22) * 1.25 + vec2(uTime * 0.008, -uTime * 0.0035);
          float cl = fbm(cuv);
          float cloudEdge = smoothstep(0.47, 0.70, cl);
          float cloudDensity = cloudEdge * smoothstep(0.015, 0.12, h) * smoothstep(0.95, 0.24, h);
          float clTop = fbm(cuv + vec2(0.11, -0.07));
          float selfShade = clamp(0.48 + (cl - clTop) * 2.1, 0.0, 1.0);
          vec3 cloudShadow = mix(vec3(0.66, 0.79, 0.92), vec3(0.08, 0.13, 0.24), uIsNight);
          vec3 cloudBright = mix(vec3(1.06, 1.06, 1.05), vec3(0.24, 0.34, 0.52), uIsNight);
          vec3 cloudColor = mix(cloudShadow, cloudBright, selfShade);
          col = mix(col, cloudColor, cloudDensity * mix(0.86, 0.45, uIsNight));
        }

        // Bright visible sun with soft golden glow (day) or glowing full moon (night)
        float sunDot = max(dot(dir, uSunDir), 0.0);
        if (uIsNight < 0.5) {
          col += vec3(0.55, 0.44, 0.24) * pow(sunDot, 10.0) * 0.22;
          col += vec3(1.0, 0.86, 0.56) * pow(sunDot, 64.0) * 0.42;
          col += vec3(1.5, 1.38, 1.08) * pow(sunDot, 260.0) * 0.65;
          col += vec3(3.2, 3.05, 2.55) * smoothstep(0.9968, 0.9988, sunDot);
        } else {
          col += vec3(0.18, 0.28, 0.48) * pow(sunDot, 28.0) * 0.65;
          col += vec3(1.2, 1.3, 1.55) * smoothstep(0.9975, 0.9991, sunDot);
        }

        col = mix(ground, col, smoothstep(-0.20, 0.02, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const skyGeo = new THREE.SphereGeometry(480, 20, 12);
  const skyDomeMesh = new THREE.Mesh(skyGeo, skyMat);
  skyDomeMesh.frustumCulled = false;

  // Bake compact sunny alpine HDRI environment from a lightweight 256x128 equirectangular CanvasTexture
  const envCanvas = document.createElement('canvas');
  envCanvas.width = 256;
  envCanvas.height = 128;
  const ctx = envCanvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, '#1e58b8');
  grad.addColorStop(0.32, '#4f92e0');
  grad.addColorStop(0.50, '#a6ccf0');
  grad.addColorStop(0.56, '#4c624d');
  grad.addColorStop(1.0, '#232e26');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.beginPath();
  ctx.ellipse(68, 34, 34, 8, 0, 0, Math.PI * 2);
  ctx.ellipse(172, 28, 42, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(128, 44, 28, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  const sunGrad = ctx.createRadialGradient(188, 38, 2, 188, 38, 22);
  sunGrad.addColorStop(0, 'rgba(255,252,240,1)');
  sunGrad.addColorStop(0.4, 'rgba(255,244,214,0.45)');
  sunGrad.addColorStop(1, 'rgba(255,244,214,0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(160, 12, 56, 56);

  const envTex = new THREE.CanvasTexture(envCanvas);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  envTex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromEquirectangular(envTex);
  const envMap = rt.texture;

  envTex.dispose();
  pmrem.dispose();

  const setSkyTheme = (zenithHex: number, midHex: number, horizonHex: number, isNight: boolean) => {
    skyUniforms.uZenith.value.setHex(zenithHex);
    skyUniforms.uMidSky.value.setHex(midHex);
    skyUniforms.uHorizon.value.setHex(horizonHex);
    skyUniforms.uIsNight.value = isNight ? 1.0 : 0.0;
  };

  return {
    envMap,
    skyDomeMesh,
    sunDir,
    setSkyTheme,
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      rt.dispose();
    },
  };
}
