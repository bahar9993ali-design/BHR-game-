import * as THREE from 'three';
import { createMilestoneTexture, type ProceduralTexturePack } from './textures';
import { QualityLevel } from './types';

export const ROAD_WIDTH = 10.6;
export const ROAD_HALF = ROAD_WIDTH * 0.5;
export const WORLD_LENGTH_BACK = 34;
export const WORLD_LENGTH_AHEAD = 260;

export interface MountainWorld {
  roadMesh: THREE.Mesh;
  roadMat: THREE.MeshStandardMaterial;
  cliffMesh: THREE.Mesh;
  cliffMat: THREE.MeshStandardMaterial;
  valleyMesh: THREE.Mesh;
  farRidgesGroup: THREE.Group;
  puddles: THREE.Mesh[];
  puddleMat: THREE.ShaderMaterial;
  barriersMesh: THREE.InstancedMesh;
  pineTrunks: THREE.InstancedMesh;
  pineCrown1: THREE.InstancedMesh;
  pineCrown2: THREE.InstancedMesh;
  pineCrown3: THREE.InstancedMesh;
  mistGroup: THREE.Group;
  shaftsGroup: THREE.Group;
  milestoneMesh: THREE.Mesh;
  getCurveOffsetX: (z: number) => number;
  getRoadCurveSlope: (z: number) => number;
  update: (distanceM: number, time: number, dt: number, speedMps: number) => void;
  setEffects: (opts: {
    displacement: boolean;
    ao: boolean;
    roughness: boolean;
    planarReflection: boolean;
    volumetricFog: boolean;
  }) => void;
  setQuality: (q: QualityLevel) => void;
  setCurveScale: (scale: number) => void;
  setValleyTint: (hex: number) => void;
  setFogColor: (hex: number) => void;
  getReflectTarget: () => THREE.WebGLRenderTarget | null;
  updateReflection: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
  ) => void;
  dispose: () => void;
}

interface TreeInstanceData {
  z: number;
  localX: number;
  scale: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  tint: THREE.Color;
}

interface BarrierInstanceData {
  z: number;
}

const _lookDir = new THREE.Vector3();
const _reflectTarget = new THREE.Vector3();

export function createMountainWorld(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  initialQuality: QualityLevel,
): MountainWorld {
  const dummy = new THREE.Object3D();
  const zSegs = 48;
  const totalLen = WORLD_LENGTH_BACK + WORLD_LENGTH_AHEAD;

  let currentCurve = 0.0012;
  let curveScale = 1.0;
  let scrollZ = 0;

  const getCurveOffsetX = (z: number): number => {
    // Smooth curve bends ahead (-z) while keeping z = 0..+8 completely flat for exact planar puddle reflections
    const eff = Math.max(0, -z - 6);
    const capped = Math.min(eff, 230);
    return currentCurve * capped * capped;
  };

  const getRoadCurveSlope = (z: number): number => {
    const eff = Math.max(0, -z - 6);
    const capped = Math.min(eff, 230);
    return -2 * currentCurve * capped;
  };

  // ------------------------------------------------------------------
  // 1. ROAD MESH (single-sided facing +Y so reflection camera sees right through underside!)
  // ------------------------------------------------------------------
  const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, totalLen, 16, zSegs);
  roadGeo.rotateX(-Math.PI / 2);
  roadGeo.translate(0, 0, WORLD_LENGTH_BACK - totalLen * 0.5);
  // Set uv2 for aoMap
  roadGeo.setAttribute('uv2', roadGeo.attributes.uv.clone());
  const roadBasePos = new Float32Array((roadGeo.attributes.position.array as Float32Array).length);
  roadBasePos.set(roadGeo.attributes.position.array as Float32Array);

  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.roadAlbedo,
    normalMap: textures.roadNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: textures.roadRoughness,
    roughness: 1.0,
    metalness: 0.14,
    aoMap: textures.roadAO,
    aoMapIntensity: 1.15,
    envMapIntensity: 1.35,
    side: THREE.FrontSide,
  });

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  scene.add(roadMesh);

  // ------------------------------------------------------------------
  // 2. ROCKY CLIFF WALL (Left side, x < -ROAD_HALF) with REAL Displacement Map + AO
  // ------------------------------------------------------------------
  const cliffSegsZ = 44;
  const cliffSegsY = 12;
  const cliffHeight = 32;
  const cliffGeo = new THREE.PlaneGeometry(totalLen, cliffHeight, cliffSegsZ, cliffSegsY);
  // Rotate so length runs along Z and face points toward +X (toward road)
  cliffGeo.rotateY(Math.PI / 2);
  cliffGeo.translate(-ROAD_HALF - 0.8, cliffHeight * 0.42, WORLD_LENGTH_BACK - totalLen * 0.5);
  // Add organic rock slope lean back into the mountain so it feels natural, not a vertical wall
  const cPos = cliffGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const y = cPos.getY(i);
    const z = cPos.getZ(i);
    const hNorm = Math.max(0, y / cliffHeight);
    const macroWave = Math.sin(z * 0.055) * 1.35 + Math.cos(z * 0.13) * 0.65;
    cPos.setX(i, cPos.getX(i) - hNorm * hNorm * 11.5 + macroWave * hNorm);
  }
  cliffGeo.computeVertexNormals();
  cliffGeo.setAttribute('uv2', cliffGeo.attributes.uv.clone());
  const cliffBasePos = new Float32Array((cliffGeo.attributes.position.array as Float32Array).length);
  cliffBasePos.set(cliffGeo.attributes.position.array as Float32Array);

  const cliffMat = new THREE.MeshStandardMaterial({
    map: textures.rockAlbedo,
    normalMap: textures.rockNormal,
    normalScale: new THREE.Vector2(1.5, 1.5),
    displacementMap: textures.rockDisplacement,
    displacementScale: 3.1,
    displacementBias: -1.1,
    aoMap: textures.rockAO,
    aoMapIntensity: 0.95,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.95,
  });

  const cliffMesh = new THREE.Mesh(cliffGeo, cliffMat);
  cliffMesh.receiveShadow = true;
  cliffMesh.castShadow = true;
  scene.add(cliffMesh);

  // Subtle dirt shoulder strip right against cliff base
  const shoulderGeo = new THREE.PlaneGeometry(3.2, totalLen, 2, zSegs);
  shoulderGeo.rotateX(-Math.PI / 2);
  shoulderGeo.translate(-ROAD_HALF - 1.5, -0.02, WORLD_LENGTH_BACK - totalLen * 0.5);
  const shoulderBasePos = new Float32Array((shoulderGeo.attributes.position.array as Float32Array).length);
  shoulderBasePos.set(shoulderGeo.attributes.position.array as Float32Array);
  const shoulderMesh = new THREE.Mesh(
    shoulderGeo,
    new THREE.MeshStandardMaterial({ color: 0x6f5f4c, roughness: 0.96, metalness: 0.02 }),
  );
  shoulderMesh.receiveShadow = true;
  scene.add(shoulderMesh);

  // ------------------------------------------------------------------
  // 3. DEEP VALLEY SLOPE (Right side, x > ROAD_HALF)
  // ------------------------------------------------------------------
  const valleyWidth = 96;
  const valleyGeo = new THREE.PlaneGeometry(valleyWidth, totalLen, 14, zSegs);
  valleyGeo.rotateX(-Math.PI / 2);
  valleyGeo.translate(ROAD_HALF + valleyWidth * 0.5, 0, WORLD_LENGTH_BACK - totalLen * 0.5);

  const valleySlopeY = (localOffsetFromEdge: number, zSeed: number): number => {
    // Drops steeply into a dramatic Himalayan gorge
    const d = Math.max(0, localOffsetFromEdge);
    const drop = -Math.pow(d * 0.145, 1.38) * 10.5 - 0.15;
    const undul = Math.sin(zSeed * 0.05 + d * 0.09) * 1.8 * Math.min(1, d / 10);
    return drop + undul;
  };

  const vPos = valleyGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < vPos.count; i++) {
    const x = vPos.getX(i);
    const z = vPos.getZ(i);
    vPos.setY(i, valleySlopeY(x - ROAD_HALF, z));
  }
  valleyGeo.computeVertexNormals();
  const valleyBasePos = new Float32Array((valleyGeo.attributes.position.array as Float32Array).length);
  valleyBasePos.set(valleyGeo.attributes.position.array as Float32Array);

  const valleyMat = new THREE.MeshStandardMaterial({
    map: textures.valleyAlbedo,
    roughness: 0.96,
    metalness: 0.02,
    envMapIntensity: 0.35,
  });
  const valleyMesh = new THREE.Mesh(valleyGeo, valleyMat);
  valleyMesh.receiveShadow = true;
  scene.add(valleyMesh);

  // Distant lush green layered Himalayan mountains across the valley & horizon
  const farRidgesGroup = new THREE.Group();
  const ridgeConfigs = [
    { x: 128, y: -16, z: -152, r: 98, h: 124, color: 0x2d5e3a },
    { x: 176, y: -18, z: -236, r: 128, h: 158, color: 0x3b6e4c },
    { x: -10, y: -8, z: -278, r: 152, h: 132, color: 0x457a59 },
    { x: 102, y: -12, z: -58, r: 80, h: 102, color: 0x275434 },
    { x: -98, y: -2, z: -195, r: 112, h: 148, color: 0x31623d },
    { x: -125, y: 0, z: -92, r: 86, h: 112, color: 0x2a5736 },
    { x: 56, y: -10, z: -262, r: 120, h: 142, color: 0x3e7251 },
  ];
  ridgeConfigs.forEach((rc) => {
    const geo = new THREE.ConeGeometry(rc.r, rc.h, 7);
    const mat = new THREE.MeshStandardMaterial({
      color: rc.color,
      roughness: 0.96,
      metalness: 0.0,
      flatShading: true,
    });
    const peak = new THREE.Mesh(geo, mat);
    peak.position.set(rc.x, rc.y + rc.h * 0.25, rc.z);
    peak.scale.set(1.22, 0.86, 1.8);
    farRidgesGroup.add(peak);
  });
  scene.add(farRidgesGroup);

  // ------------------------------------------------------------------
  // 4. YELLOW-BLACK INDIAN MOUNTAIN PARAPET BARRIER BLOCKS (InstancedMesh)
  // ------------------------------------------------------------------
  const barrierSpacing = 6.2;
  const barrierCount = Math.floor(totalLen / barrierSpacing);
  const barrierGeo = new THREE.BoxGeometry(0.66, 0.82, 2.25);
  const barrierMat = new THREE.MeshStandardMaterial({
    map: textures.barrierAlbedo,
    roughness: 0.82,
    metalness: 0.06,
  });
  const barriersMesh = new THREE.InstancedMesh(barrierGeo, barrierMat, barrierCount);
  barriersMesh.castShadow = true;
  barriersMesh.receiveShadow = true;
  barriersMesh.frustumCulled = false;
  const barrierData: BarrierInstanceData[] = [];
  for (let i = 0; i < barrierCount; i++) {
    barrierData.push({ z: WORLD_LENGTH_BACK - i * barrierSpacing });
  }
  scene.add(barriersMesh);

  // ------------------------------------------------------------------
  // 5. INSTANCED HIMALAYAN PINE / DEODAR TREES (composite trunk + 3 conical tiers)
  // ------------------------------------------------------------------
  const maxTrees = 150;
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 3.8, 6);
  trunkGeo.translate(0, 1.9, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3322, roughness: 0.94 });

  const c1Geo = new THREE.ConeGeometry(2.7, 4.4, 7);
  c1Geo.translate(0, 4.3, 0);
  const c2Geo = new THREE.ConeGeometry(2.1, 4.0, 7);
  c2Geo.translate(0, 6.9, 0);
  const c3Geo = new THREE.ConeGeometry(1.4, 3.4, 7);
  c3Geo.translate(0, 9.2, 0);

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted per instance with setColorAt
    roughness: 0.88,
    metalness: 0.02,
    flatShading: true,
  });

  const pineTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
  const pineCrown1 = new THREE.InstancedMesh(c1Geo, foliageMat, maxTrees);
  const pineCrown2 = new THREE.InstancedMesh(c2Geo, foliageMat, maxTrees);
  const pineCrown3 = new THREE.InstancedMesh(c3Geo, foliageMat, maxTrees);
  [pineTrunks, pineCrown1, pineCrown2, pineCrown3].forEach((m) => {
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
    scene.add(m);
  });

  const treePalette = [0x1f4f2b, 0x2a6134, 0x1b4528, 0x346e38, 0x255730];
  const treeData: TreeInstanceData[] = [];
  for (let i = 0; i < maxTrees; i++) {
    // Dense pines on valley side (right) plus crowning the hills above the rocky cliff (left)
    const onCliffTop = i % 4 === 0;
    const localX = onCliffTop
      ? -ROAD_HALF - 11.2 - ((i * 3.1) % 14)
      : ROAD_HALF + 3.0 + Math.pow((i * 0.6180339) % 1, 0.72) * 56;
    const z = WORLD_LENGTH_BACK - ((i * 1.97) % totalLen);
    treeData.push({
      z,
      localX,
      scale: 0.78 + ((i * 37) % 100) / 140,
      rotY: (i * 1.7) % 6.28,
      tiltX: (((i * 13) % 10) - 5) * 0.012,
      tiltZ: (((i * 29) % 10) - 5) * 0.012,
      tint: new THREE.Color(treePalette[i % treePalette.length]),
    });
  }
  for (let i = 0; i < maxTrees; i++) {
    pineCrown1.setColorAt(i, treeData[i].tint);
    pineCrown2.setColorAt(i, treeData[i].tint.clone().offsetHSL(0.01, 0.02, 0.03));
    pineCrown3.setColorAt(i, treeData[i].tint.clone().offsetHSL(0.02, 0.02, 0.05));
  }
  if (pineCrown1.instanceColor) pineCrown1.instanceColor.needsUpdate = true;
  if (pineCrown2.instanceColor) pineCrown2.instanceColor.needsUpdate = true;
  if (pineCrown3.instanceColor) pineCrown3.instanceColor.needsUpdate = true;

  // ------------------------------------------------------------------
  // 5b. INSTANCED BROADLEAF JUNGLE TREES (canopy variety, valley + cliff-top hills)
  // ------------------------------------------------------------------
  const maxBroadleaf = 100;
  const broadTrunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 3.6, 5);
  broadTrunkGeo.translate(0, 1.8, 0);
  const broadCrownGeo = new THREE.DodecahedronGeometry(2.65, 0);
  broadCrownGeo.scale(1.18, 0.84, 1.12);
  broadCrownGeo.translate(0, 4.9, 0);

  const broadTrunks = new THREE.InstancedMesh(broadTrunkGeo, trunkMat, maxBroadleaf);
  const broadCrowns = new THREE.InstancedMesh(broadCrownGeo, foliageMat, maxBroadleaf);
  [broadTrunks, broadCrowns].forEach((m) => {
    m.frustumCulled = false;
    m.castShadow = false;
    m.receiveShadow = false;
    scene.add(m);
  });

  const broadPalette = [0x2e6e35, 0x3b8238, 0x265e30, 0x49913f, 0x327534];
  const broadData: TreeInstanceData[] = [];
  for (let i = 0; i < maxBroadleaf; i++) {
    const onCliffTop = i % 3 === 0;
    const localX = onCliffTop
      ? -ROAD_HALF - 11.8 - ((i * 2.7) % 16)
      : ROAD_HALF + 2.8 + Math.pow((i * 0.754877) % 1, 0.68) * 60;
    const z = WORLD_LENGTH_BACK - ((i * 2.93) % totalLen);
    const tint = new THREE.Color(broadPalette[i % broadPalette.length]);
    broadData.push({
      z,
      localX,
      scale: 0.72 + ((i * 41) % 100) / 135,
      rotY: (i * 2.3) % 6.28,
      tiltX: (((i * 7) % 10) - 5) * 0.01,
      tiltZ: (((i * 19) % 10) - 5) * 0.01,
      tint,
    });
    broadCrowns.setColorAt(i, tint);
  }
  if (broadCrowns.instanceColor) broadCrowns.instanceColor.needsUpdate = true;

  // ------------------------------------------------------------------
  // 5c. INSTANCED JUNGLE BUSHES & SHRUBS (low-poly, zero shadows)
  // ------------------------------------------------------------------
  const maxBushes = 180;
  const bushGeo = new THREE.IcosahedronGeometry(1.1, 0);
  bushGeo.scale(1.22, 0.72, 1.08);
  bushGeo.translate(0, 0.45, 0);
  const bushMesh = new THREE.InstancedMesh(bushGeo, foliageMat, maxBushes);
  bushMesh.frustumCulled = false;
  bushMesh.castShadow = false;
  bushMesh.receiveShadow = false;
  scene.add(bushMesh);

  const bushPalette = [0x2f6b2f, 0x468034, 0x25592b, 0x568f3a, 0x387532];
  const bushData: TreeInstanceData[] = [];
  for (let i = 0; i < maxBushes; i++) {
    const mode = i % 5;
    const localX =
      mode === 0
        ? -ROAD_HALF - 1.3 - (i % 4) * 0.38 // cliff shoulder base
        : mode === 1
          ? -ROAD_HALF - 10.6 - ((i * 1.9) % 11) // hills above cliff
          : ROAD_HALF + 1.45 + Math.pow((i * 0.414213) % 1, 0.85) * 44; // valley edge & slope
    const z = WORLD_LENGTH_BACK - ((i * 1.63) % totalLen);
    const tint = new THREE.Color(bushPalette[i % bushPalette.length]);
    bushData.push({
      z,
      localX,
      scale: 0.65 + ((i * 23) % 100) / 140,
      rotY: (i * 1.4) % 6.28,
      tiltX: 0,
      tiltZ: 0,
      tint,
    });
    bushMesh.setColorAt(i, tint);
  }
  if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true;

  // ------------------------------------------------------------------
  // 5d. INSTANCED LOW-POLY GRASS TUFTS (crossed triangular clumps, 1 draw call!)
  // ------------------------------------------------------------------
  const maxGrass = 220;
  const gPos = new Float32Array([
    // Blade 1 (along X)
    -0.36, 0, 0, 0.36, 0, 0, -0.08, 0.72, 0.04,
    // Blade 2 (along Z)
    0, 0, -0.36, 0, 0, 0.36, 0.05, 0.66, 0.08,
    // Blade 3 (angled fill)
    -0.28, 0, -0.22, 0.28, 0, 0.22, 0.04, 0.56, -0.06,
  ]);
  const grassGeo = new THREE.BufferGeometry();
  grassGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  grassGeo.computeVertexNormals();
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, maxGrass);
  grassMesh.frustumCulled = false;
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = false;
  scene.add(grassMesh);

  const grassPalette = [0x4c8c36, 0x62a140, 0x3f782f, 0x70ab47, 0x559439];
  const grassData: TreeInstanceData[] = [];
  for (let i = 0; i < maxGrass; i++) {
    const onLeft = i % 2 === 0;
    const localX = onLeft
      ? -ROAD_HALF - 0.9 - ((i * 0.67) % 1.8)
      : ROAD_HALF + 0.95 + ((i * 0.89) % 14);
    const z = WORLD_LENGTH_BACK - ((i * 1.33) % totalLen);
    const tint = new THREE.Color(grassPalette[i % grassPalette.length]);
    grassData.push({
      z,
      localX,
      scale: 0.7 + ((i * 19) % 100) / 145,
      rotY: (i * 2.1) % 6.28,
      tiltX: 0,
      tiltZ: 0,
      tint,
    });
    grassMesh.setColorAt(i, tint);
  }
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;

  // ------------------------------------------------------------------
  // 5e. LIGHTWEIGHT FLYING BIRDS (6 gliding low-poly V-wing birds in the sky)
  // ------------------------------------------------------------------
  const birdsGroup = new THREE.Group();
  const birdWingGeo = new THREE.PlaneGeometry(0.95, 0.24);
  birdWingGeo.translate(0.475, 0, 0);
  const birdMat = new THREE.MeshBasicMaterial({
    color: 0x1e293b,
    side: THREE.DoubleSide,
    fog: false,
  });
  const birds: Array<{
    pivot: THREE.Group;
    leftWing: THREE.Mesh;
    rightWing: THREE.Mesh;
    baseX: number;
    baseY: number;
    baseZ: number;
    radius: number;
    speed: number;
    flapSpeed: number;
    phase: number;
  }> = [];
  for (let i = 0; i < 6; i++) {
    const pivot = new THREE.Group();
    const leftWing = new THREE.Mesh(birdWingGeo, birdMat);
    leftWing.rotation.y = Math.PI;
    const rightWing = new THREE.Mesh(birdWingGeo, birdMat);
    pivot.add(leftWing, rightWing);
    pivot.scale.setScalar(0.85 + (i % 3) * 0.28);
    birdsGroup.add(pivot);
    birds.push({
      pivot,
      leftWing,
      rightWing,
      baseX: 16 + (i % 3) * 18,
      baseY: 22 + (i % 4) * 5.2,
      baseZ: -58 - i * 16,
      radius: 8 + (i % 3) * 5.5,
      speed: 0.28 + (i % 3) * 0.1,
      flapSpeed: 5.8 + (i % 3) * 1.1,
      phase: i * 1.35,
    });
  }
  scene.add(birdsGroup);

  // ------------------------------------------------------------------
  // 6. PLANAR REFLECTION PUDDLES (Lazy-allocated mirror target — ZERO VRAM when OFF!)
  // ------------------------------------------------------------------
  const getReflectSize = (q: QualityLevel) => (q === 'high' ? 256 : q === 'medium' ? 192 : 128);
  const fallbackReflTex = new THREE.DataTexture(new Uint8Array([32, 48, 66, 255]), 1, 1);
  fallbackReflTex.needsUpdate = true;
  let reflectRT: THREE.WebGLRenderTarget | null = null;

  const puddleY = 0.032;
  const reflectVP = new THREE.Matrix4();
  const reflectCam = new THREE.PerspectiveCamera();

  const puddleMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      tReflection: { value: fallbackReflTex },
      uReflectVP: { value: reflectVP },
      uTime: { value: 0 },
      uUseReflection: { value: 0.0 },
      uFogColor: { value: new THREE.Color(0xa8cce8) },
      uFogNear: { value: 95.0 },
      uFogFar: { value: 420.0 },
    },
    vertexShader: `
      uniform mat4 uReflectVP;
      varying vec2 vUv;
      varying vec4 vReflectClip;
      varying float vDist;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vReflectClip = uReflectVP * worldPos;
        vec4 mvPos = viewMatrix * worldPos;
        vDist = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D tReflection;
      uniform float uTime;
      uniform float uUseReflection;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec2 vUv;
      varying vec4 vReflectClip;
      varying float vDist;

      void main() {
        // Organic irregular puddle shape
        vec2 p = vUv * 2.0 - 1.0;
        float wobble = sin(p.x * 3.1 + 1.2) * 0.14 + cos(p.y * 2.7 - 0.5) * 0.16 + sin((p.x + p.y) * 4.5) * 0.07;
        float d = length(p * vec2(0.95, 1.08)) + wobble;
        float mask = 1.0 - smoothstep(0.56, 0.90, d);
        if (mask < 0.02) discard;

        // Subtle crisp surface ripples distorting reflection UVs
        float r1 = sin(length(p - vec2(0.18, -0.1)) * 24.0 - uTime * 3.2);
        float r2 = sin(length(p + vec2(0.28, 0.24)) * 18.0 - uTime * 2.4);
        vec2 ripple = vec2(r1 + r2, r1 - r2) * 0.0028;

        vec2 projUv = vReflectClip.xy / max(vReflectClip.w, 0.0001) * 0.5 + 0.5;
        vec2 rUv = clamp(projUv + ripple, 0.005, 0.995);

        vec3 reflCol = texture2D(tReflection, rUv).rgb;
        vec3 wetDark = vec3(0.06, 0.08, 0.10);

        // Crisp mirror reflection when ON; flat dark wet patch when OFF
        vec3 finalCol = mix(wetDark, mix(wetDark, reflCol * 1.04, 0.84), uUseReflection);

        // Gentle sunlight shimmer along ripples
        float spec = pow(max(r1 * 0.5 + 0.5, 0.0), 10.0) * 0.05 * uUseReflection;
        finalCol += vec3(1.0, 0.97, 0.92) * spec;

        // Zero fog inside uFogNear so nearby road puddles stay crystal clear
        float fogFactor = smoothstep(uFogNear, uFogFar, vDist);
        finalCol = mix(finalCol, uFogColor, clamp(fogFactor, 0.0, 0.85));

        float alpha = mask * mix(0.66, 0.90, uUseReflection);
        gl_FragColor = vec4(finalCol, alpha);
      }
    `,
  });

  // 4 large puddles recycling down the road (always keeping one directly under/ahead of player car!)
  const puddleGeo = new THREE.PlaneGeometry(5.6, 13.5);
  puddleGeo.rotateX(-Math.PI / 2);
  const puddles: THREE.Mesh[] = [];
  const puddleConfigs = [
    { z: -0.5, x: 0.4 },
    { z: -18.5, x: -1.4 },
    { z: -48.0, x: 1.5 },
    { z: -86.0, x: -1.0 },
  ];
  for (const cfg of puddleConfigs) {
    const p = new THREE.Mesh(puddleGeo, puddleMat);
    p.position.set(cfg.x, puddleY, cfg.z);
    p.userData.localX = cfg.x;
    p.userData.z = cfg.z;
    p.renderOrder = 1;
    scene.add(p);
    puddles.push(p);
  }

  // ------------------------------------------------------------------
  // 7. LIGHT VALLEY MIST (strictly deep down in the gorge, never touching road/car/cliff)
  // ------------------------------------------------------------------
  const mistGroup = new THREE.Group();
  const mistMat = new THREE.MeshBasicMaterial({
    map: textures.mistPuff,
    color: 0xdbeeff,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mistPlanes: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; speed: number; phase: number }> = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(58, 16), mistMat);
    const bx = ROAD_HALF + 36 + (i % 3) * 18;
    const bz = -35 - i * 20;
    m.position.set(bx, -22 + (i % 3) * 2.5, bz);
    m.rotation.y = -0.35 + (i % 3) * 0.18;
    mistGroup.add(m);
    mistPlanes.push({ mesh: m, baseX: bx, baseZ: bz, speed: 0.3 + (i % 3) * 0.2, phase: i * 1.1 });
  }
  scene.add(mistGroup);

  const shaftsGroup = new THREE.Group();
  const shaftMat = new THREE.MeshBasicMaterial({
    map: textures.shaftBeam,
    color: 0xfff3d8,
    transparent: true,
    opacity: 0.06,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const shaftConfigs = [
    { x: 38, y: 12, z: -68, w: 20, h: 52, rz: 0.56 },
    { x: 46, y: 16, z: -124, w: 24, h: 58, rz: 0.54 },
    { x: 40, y: 14, z: -178, w: 26, h: 64, rz: 0.58 },
  ];
  const shaftMeshes: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }> = [];
  shaftConfigs.forEach((sc, i) => {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(sc.w, sc.h), shaftMat);
    s.position.set(sc.x, sc.y, sc.z);
    s.rotation.z = sc.rz;
    s.rotation.y = -0.22;
    shaftsGroup.add(s);
    shaftMeshes.push({ mesh: s, baseX: sc.x, baseZ: sc.z, phase: i * 1.7 });
  });
  scene.add(shaftsGroup);

  // ------------------------------------------------------------------
  // 8. INDIAN HIGHWAY MILESTONE STONE (rolls down the valley shoulder)
  // ------------------------------------------------------------------
  let lastKmShown = 9;
  const milestoneTex = createMilestoneTexture('9', 'HOME');
  const milestoneMat = new THREE.MeshStandardMaterial({ map: milestoneTex, roughness: 0.85 });
  const milestoneMesh = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.08, 0.34), milestoneMat);
  milestoneMesh.castShadow = true;
  milestoneMesh.visible = false; // Replaced by roadside photo billboards at every km
  let milestoneZ = -50;
  scene.add(milestoneMesh);

  let fogEnabled = false;
  let reflectionEnabled = false;
  let quality: QualityLevel = initialQuality;
  let reflectFrameSkip = 0;

  const releaseReflectTarget = () => {
    if (reflectRT) {
      reflectRT.dispose();
      reflectRT = null;
    }
    puddleMat.uniforms.tReflection.value = fallbackReflTex;
  };

  const ensureReflectTarget = () => {
    if (!reflectionEnabled) {
      releaseReflectTarget();
      return;
    }
    const targetSize = getReflectSize(quality);
    if (reflectRT && reflectRT.width === targetSize) return;
    releaseReflectTarget();
    reflectRT = new THREE.WebGLRenderTarget(targetSize, targetSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
    });
    puddleMat.uniforms.tReflection.value = reflectRT.texture;
  };

  const updateBentGeometry = (geo: THREE.BufferGeometry, baseArr: Float32Array) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const bz = baseArr[i + 2];
      arr[i] = baseArr[i] + getCurveOffsetX(bz);
    }
    pos.needsUpdate = true;
  };

  const applyQualityCounts = (q: QualityLevel) => {
    quality = q;
    const activeTrees = q === 'high' ? 145 : q === 'medium' ? 105 : 70;
    pineTrunks.count = activeTrees;
    pineCrown1.count = activeTrees;
    pineCrown2.count = activeTrees;
    pineCrown3.count = activeTrees;

    const activeBroad = q === 'high' ? 95 : q === 'medium' ? 70 : 45;
    broadTrunks.count = activeBroad;
    broadCrowns.count = activeBroad;

    bushMesh.count = q === 'high' ? 170 : q === 'medium' ? 120 : 75;
    grassMesh.count = q === 'high' ? 210 : q === 'medium' ? 145 : 90;

    ensureReflectTarget();
  };
  applyQualityCounts(initialQuality);

  const update = (distanceM: number, time: number, dt: number, speedMps: number) => {
    // Smooth winding mountain pass curvature profile scaled by active level difficulty
    currentCurve =
      (0.0022 * Math.sin(distanceM * 0.0055) +
        0.0014 * Math.sin(distanceM * 0.013 + 1.4) +
        0.0007 * Math.cos(distanceM * 0.024)) *
      curveScale;

    // Scroll textures cleanly matched to road forward speed (positive offset moves features from ahead toward camera)
    scrollZ += speedMps * dt;
    const roadRepeatMeters = totalLen / 20;
    textures.roadAlbedo.offset.y = scrollZ / roadRepeatMeters;
    textures.roadNormal.offset.y = scrollZ / roadRepeatMeters;
    textures.roadRoughness.offset.y = scrollZ / roadRepeatMeters;
    textures.roadAO.offset.y = scrollZ / roadRepeatMeters;

    textures.rockAlbedo.offset.x = scrollZ / 16.5;
    textures.rockNormal.offset.x = scrollZ / 16.5;
    textures.rockDisplacement.offset.x = scrollZ / 16.5;
    textures.rockAO.offset.x = scrollZ / 16.5;

    textures.valleyAlbedo.offset.y = scrollZ / 13.5;

    // Bend road, cliff, shoulder, and valley meshes around the mountain corner
    updateBentGeometry(roadGeo, roadBasePos);
    updateBentGeometry(cliffGeo, cliffBasePos);
    updateBentGeometry(shoulderGeo, shoulderBasePos);
    updateBentGeometry(valleyGeo, valleyBasePos);

    // Scroll yellow-black barrier parapet blocks
    for (let i = 0; i < barrierCount; i++) {
      let z = barrierData[i].z + speedMps * dt;
      while (z > WORLD_LENGTH_BACK) z -= totalLen;
      barrierData[i].z = z;
      const cx = getCurveOffsetX(z) + ROAD_HALF + 0.42;
      const slope = getRoadCurveSlope(z);
      dummy.position.set(cx, 0.39, z);
      dummy.rotation.set(0, Math.atan(slope), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barriersMesh.setMatrixAt(i, dummy.matrix);
    }
    barriersMesh.instanceMatrix.needsUpdate = true;

    // Scroll instanced pine trees down the valley slope & cliff-top hills
    for (let i = 0; i < pineTrunks.count; i++) {
      const td = treeData[i];
      let z = td.z + speedMps * dt;
      while (z > WORLD_LENGTH_BACK) z -= totalLen;
      td.z = z;
      const cx = getCurveOffsetX(z) + td.localX;
      const y = td.localX < 0 ? 19.5 + (i % 4) * 1.4 : valleySlopeY(td.localX - ROAD_HALF, z) - 0.5;
      dummy.position.set(cx, y, z);
      dummy.rotation.set(td.tiltX, td.rotY, td.tiltZ);
      dummy.scale.setScalar(td.scale);
      dummy.updateMatrix();
      pineTrunks.setMatrixAt(i, dummy.matrix);
      pineCrown1.setMatrixAt(i, dummy.matrix);
      pineCrown2.setMatrixAt(i, dummy.matrix);
      pineCrown3.setMatrixAt(i, dummy.matrix);
    }
    pineTrunks.instanceMatrix.needsUpdate = true;
    pineCrown1.instanceMatrix.needsUpdate = true;
    pineCrown2.instanceMatrix.needsUpdate = true;
    pineCrown3.instanceMatrix.needsUpdate = true;

    // Scroll instanced broadleaf jungle trees
    for (let i = 0; i < broadTrunks.count; i++) {
      const td = broadData[i];
      let z = td.z + speedMps * dt;
      while (z > WORLD_LENGTH_BACK) z -= totalLen;
      td.z = z;
      const cx = getCurveOffsetX(z) + td.localX;
      const y = td.localX < 0 ? 19.0 + (i % 5) * 1.2 : valleySlopeY(td.localX - ROAD_HALF, z) - 0.6;
      dummy.position.set(cx, y, z);
      dummy.rotation.set(td.tiltX, td.rotY, td.tiltZ);
      dummy.scale.setScalar(td.scale);
      dummy.updateMatrix();
      broadTrunks.setMatrixAt(i, dummy.matrix);
      broadCrowns.setMatrixAt(i, dummy.matrix);
    }
    broadTrunks.instanceMatrix.needsUpdate = true;
    broadCrowns.instanceMatrix.needsUpdate = true;

    // Scroll instanced bushes (shoulder base, cliff-top hills & valley slope)
    for (let i = 0; i < bushMesh.count; i++) {
      const bd = bushData[i];
      let z = bd.z + speedMps * dt;
      while (z > WORLD_LENGTH_BACK) z -= totalLen;
      bd.z = z;
      const cx = getCurveOffsetX(z) + bd.localX;
      const y =
        bd.localX < -ROAD_HALF - 5
          ? 20.5 + (i % 3) * 1.2
          : bd.localX < 0
            ? -0.05
            : valleySlopeY(bd.localX - ROAD_HALF, z) - 0.2;
      dummy.position.set(cx, y, z);
      dummy.rotation.set(0, bd.rotY, 0);
      dummy.scale.setScalar(bd.scale);
      dummy.updateMatrix();
      bushMesh.setMatrixAt(i, dummy.matrix);
    }
    bushMesh.instanceMatrix.needsUpdate = true;

    // Scroll instanced low-poly grass tufts along cliff base & valley rim
    for (let i = 0; i < grassMesh.count; i++) {
      const gd = grassData[i];
      let z = gd.z + speedMps * dt;
      while (z > WORLD_LENGTH_BACK) z -= totalLen;
      gd.z = z;
      const cx = getCurveOffsetX(z) + gd.localX;
      const y = gd.localX < 0 ? -0.02 : valleySlopeY(gd.localX - ROAD_HALF, z) - 0.05;
      dummy.position.set(cx, y, z);
      dummy.rotation.set(0, gd.rotY, 0);
      dummy.scale.setScalar(gd.scale);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
    }
    grassMesh.instanceMatrix.needsUpdate = true;

    // Animate small flock of gliding birds high over the green valley
    for (const b of birds) {
      const ang = time * b.speed + b.phase;
      const bx = b.baseX + Math.cos(ang) * b.radius;
      const bz = b.baseZ + Math.sin(ang) * (b.radius * 0.7);
      const by = b.baseY + Math.sin(ang * 2.0) * 1.2;
      b.pivot.position.set(bx, by, bz);
      b.pivot.rotation.y = -ang + Math.PI * 0.5;
      const flap = Math.sin(time * b.flapSpeed + b.phase) * 0.45;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    }

    // Scroll reflective puddles along the road
    puddleMat.uniforms.uTime.value = time;
    for (const p of puddles) {
      let z = (p.userData.z as number) + speedMps * dt;
      if (z > 20) z -= 136;
      p.userData.z = z;
      const cx = getCurveOffsetX(z) + (p.userData.localX as number);
      p.position.set(cx, puddleY, z);
      p.rotation.y = Math.atan(getRoadCurveSlope(z));
    }

    // Legacy milestone kept hidden while photo billboards mark every 1 km
    if (milestoneMesh.visible) {
      milestoneZ += speedMps * dt;
      if (milestoneZ > 16) {
        milestoneZ -= 140;
        const kmLeft = Math.max(0, Math.ceil((9000 - distanceM) / 1000));
        if (kmLeft !== lastKmShown) {
          lastKmShown = kmLeft;
          const nextTex = createMilestoneTexture(String(kmLeft), kmLeft === 0 ? 'GOAL' : 'HOME');
          milestoneMat.map?.dispose();
          milestoneMat.map = nextTex;
          milestoneMat.needsUpdate = true;
        }
      }
      milestoneMesh.position.set(getCurveOffsetX(milestoneZ) + ROAD_HALF + 1.05, 0.54, milestoneZ);
      milestoneMesh.rotation.y = Math.atan(getRoadCurveSlope(milestoneZ));
    }

    // Drift valley mist & subtle shimmer light shafts
    if (fogEnabled) {
      for (const mp of mistPlanes) {
        let bz = mp.baseZ + speedMps * dt * 0.4;
        if (bz > 14) bz -= 224;
        mp.baseZ = bz;
        mp.mesh.position.x = mp.baseX + getCurveOffsetX(bz) + Math.sin(time * mp.speed + mp.phase) * 5.0;
        mp.mesh.position.z = bz;
      }
      for (const sp of shaftMeshes) {
        let bz = sp.baseZ + speedMps * dt * 0.16;
        if (bz > 8) bz -= 180;
        sp.baseZ = bz;
        sp.mesh.position.x = sp.baseX + getCurveOffsetX(bz) * 0.45 + Math.sin(time * 0.4 + sp.phase) * 2.0;
        sp.mesh.position.z = bz;
      }
      shaftMat.opacity = 0.055 + Math.sin(time * 0.6) * 0.015;
    }
  };

  const updateReflection = (
    renderer: THREE.WebGLRenderer,
    targetScene: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
  ) => {
    if (!reflectionEnabled || !reflectRT) return;
    // Update every other frame on Medium/Low quality for crisp 30+ FPS on mid-range phones
    if (quality !== 'high') {
      reflectFrameSkip = (reflectFrameSkip + 1) % 2;
      if (reflectFrameSkip !== 0) return;
    }

    reflectCam.fov = mainCam.fov;
    reflectCam.aspect = mainCam.aspect;
    reflectCam.near = mainCam.near;
    reflectCam.far = mainCam.far;
    reflectCam.updateProjectionMatrix();

    reflectCam.position.set(
      mainCam.position.x,
      2 * puddleY - mainCam.position.y,
      mainCam.position.z,
    );

    mainCam.getWorldDirection(_lookDir);
    _reflectTarget.copy(mainCam.position).add(_lookDir.multiplyScalar(20));
    _reflectTarget.y = 2 * puddleY - _reflectTarget.y;
    reflectCam.up.set(0, 1, 0);
    reflectCam.lookAt(_reflectTarget);
    reflectCam.updateMatrixWorld();
    reflectCam.matrixWorldInverse.copy(reflectCam.matrixWorld).invert();

    reflectVP.multiplyMatrices(reflectCam.projectionMatrix, reflectCam.matrixWorldInverse);
    puddleMat.uniforms.uReflectVP.value.copy(reflectVP);

    const prevFog = targetScene.fog;
    puddles.forEach((p) => (p.visible = false));
    mistGroup.visible = false;
    shaftsGroup.visible = false;

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(reflectRT);
    renderer.clear();
    renderer.render(targetScene, reflectCam);
    renderer.setRenderTarget(prevTarget);

    puddles.forEach((p) => (p.visible = true));
    mistGroup.visible = fogEnabled;
    shaftsGroup.visible = fogEnabled;
    targetScene.fog = prevFog;
  };

  const setEffects = (opts: {
    displacement: boolean;
    ao: boolean;
    roughness: boolean;
    planarReflection: boolean;
    volumetricFog: boolean;
  }) => {
    cliffMat.displacementScale = opts.displacement ? 3.1 : 0.0;
    cliffMat.displacementBias = opts.displacement ? -1.1 : 0.0;

    cliffMat.aoMapIntensity = opts.ao ? 0.95 : 0.0;
    roadMat.aoMapIntensity = opts.ao ? 0.95 : 0.0;

    roadMat.roughnessMap = opts.roughness ? textures.roadRoughness : null;
    roadMat.roughness = opts.roughness ? 1.0 : 0.88;
    roadMat.needsUpdate = true;

    reflectionEnabled = opts.planarReflection;
    puddleMat.uniforms.uUseReflection.value = opts.planarReflection ? 1.0 : 0.0;
    ensureReflectTarget();

    fogEnabled = opts.volumetricFog;
    mistGroup.visible = opts.volumetricFog;
    shaftsGroup.visible = opts.volumetricFog;
    puddleMat.uniforms.uFogNear.value = opts.volumetricFog ? 95.0 : 500.0;
    puddleMat.uniforms.uFogFar.value = opts.volumetricFog ? 420.0 : 900.0;
  };

  return {
    roadMesh,
    roadMat,
    cliffMesh,
    cliffMat,
    valleyMesh,
    farRidgesGroup,
    puddles,
    puddleMat,
    barriersMesh,
    pineTrunks,
    pineCrown1,
    pineCrown2,
    pineCrown3,
    mistGroup,
    shaftsGroup,
    milestoneMesh,
    getCurveOffsetX,
    getRoadCurveSlope,
    update,
    setEffects,
    setQuality: applyQualityCounts,
    setCurveScale: (scale: number) => {
      curveScale = scale;
    },
    setValleyTint: (hex: number) => {
      valleyMat.color.setHex(hex);
      foliageMat.color.setHex(hex);
      grassMat.color.setHex(hex);
    },
    setFogColor: (hex: number) => {
      puddleMat.uniforms.uFogColor.value.setHex(hex);
    },
    getReflectTarget: () => reflectRT,
    updateReflection,
    dispose: () => {
      releaseReflectTarget();
      fallbackReflTex.dispose();
      [
        roadGeo,
        cliffGeo,
        shoulderGeo,
        valleyGeo,
        barrierGeo,
        trunkGeo,
        c1Geo,
        c2Geo,
        c3Geo,
        broadTrunkGeo,
        broadCrownGeo,
        bushGeo,
        grassGeo,
        birdWingGeo,
        puddleGeo,
        milestoneMesh.geometry,
      ].forEach((g) => g.dispose());
      [
        roadMat,
        cliffMat,
        valleyMat,
        barrierMat,
        trunkMat,
        foliageMat,
        grassMat,
        birdMat,
        puddleMat,
        mistMat,
        shaftMat,
        milestoneMat,
        shoulderMesh.material as THREE.Material,
      ].forEach((m) => m.dispose());
      milestoneMat.map?.dispose();
      mistPlanes.forEach((mp) => mp.mesh.geometry.dispose());
      shaftMeshes.forEach((sp) => sp.mesh.geometry.dispose());
      farRidgesGroup.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
    },
  };
}
