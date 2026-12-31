import * as THREE from 'three';

export interface PlayerCarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  glassMaterial: THREE.MeshPhysicalMaterial;
  chromeMaterial: THREE.MeshStandardMaterial;
  wheels: THREE.Group[];
  frontWheelPivots: THREE.Group[];
  brakeLightMat: THREE.MeshStandardMaterial;
  aoShadow: THREE.Mesh;
  exhaustOffsets: THREE.Vector3[];
  headlightBeams: THREE.Group;
  dispose: () => void;
}

export type TrafficKind = 'truck' | 'sedan' | 'van' | 'suv';

export interface TrafficRig {
  root: THREE.Group;
  kind: TrafficKind;
  wheels: THREE.Object3D[];
  aoShadow: THREE.Mesh;
  headlightBeams: THREE.Group;
  halfWidth: number;
  halfLength: number;
  dispose: () => void;
}

function createLicensePlateTexture(text: string, bg = '#f1c40f', fg = '#15181c'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = fg;
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawHomeBanner(ctx: CanvasRenderingContext2D, text: string): void {
  ctx.fillStyle = '#1d242e';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 52px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 64);
}

function createTruckBodyTexture(baseColor: string, stripeColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 128);

  // Decorative Indian highway truck stripes & lotus border
  ctx.fillStyle = stripeColor;
  ctx.fillRect(0, 14, 256, 18);
  ctx.fillRect(0, 88, 256, 22);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(0, 38, 256, 6);
  ctx.fillRect(0, 78, 256, 6);

  ctx.fillStyle = '#f8fafc';
  for (let x = 24; x < 248; x += 48) {
    ctx.beginPath();
    ctx.arc(x, 60, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildWheel(
  radius: number,
  width: number,
  rimColor = 0xd6dbe2,
  caliperColor = 0xd92626,
  withCaliper = true,
): THREE.Group {
  const group = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x191b1f,
    roughness: 0.92,
    metalness: 0.05,
  });
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 12);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  tire.receiveShadow = true;
  group.add(tire);

  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.22,
    metalness: 0.88,
  });
  const hubGeo = new THREE.CylinderGeometry(radius * 0.64, radius * 0.64, width + 0.015, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  group.add(hub);

  // Dark inner barrel so spokes pop cleanly
  const innerGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.022, 10);
  innerGeo.rotateZ(Math.PI / 2);
  const inner = new THREE.Mesh(innerGeo, new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.7, metalness: 0.4 }));
  group.add(inner);

  // 5 machined alloy spokes
  const spokeGeo = new THREE.BoxGeometry(width + 0.032, radius * 0.14, radius * 1.06);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.rotation.x = (i / 5) * Math.PI * 2;
    group.add(spoke);
  }

  if (withCaliper) {
    const discGeo = new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, width * 0.3, 12);
    discGeo.rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, new THREE.MeshStandardMaterial({ color: 0x8f96a0, roughness: 0.35, metalness: 0.8 }));
    group.add(disc);

    const cal = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.55, radius * 0.28, radius * 0.22),
      new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.35, metalness: 0.5 }),
    );
    cal.position.set(0, radius * 0.24, -radius * 0.22);
    group.add(cal);
  }

  return group;
}

export function createPlayerCar(contactAOTex: THREE.Texture): PlayerCarRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: 0xc81e1a, // Rich Himalayan rally crimson
    metalness: 0.68,
    roughness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
    envMapIntensity: 1.45,
  });

  const accentPaintMat = new THREE.MeshPhysicalMaterial({
    color: 0x16191f, // Gloss black roof & aero contrast
    metalness: 0.5,
    roughness: 0.26,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.35,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1d2026,
    roughness: 0.84,
    metalness: 0.12,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebf2,
    roughness: 0.12,
    metalness: 0.96,
    envMapIntensity: 1.5,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e1924,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    envMapIntensity: 1.8,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xffe4ad,
    emissiveIntensity: 2.2,
    roughness: 0.1,
    metalness: 0.2,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x6b0b0b,
    emissive: 0xff1c1c,
    emissiveIntensity: 0.85,
    roughness: 0.15,
    metalness: 0.1,
  });

  // 1. Sculpted side-profile lower hull via beveled ExtrudeGeometry
  // Local coordinates: -Z is forward (driving down the road away from camera)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.15, 0.28); // rear bumper bottom
  hullShape.lineTo(-2.22, 0.78); // rear fascia
  hullShape.lineTo(-1.82, 1.02); // trunk lip
  hullShape.lineTo(0.82, 1.0);   // shoulder line to hood base
  hullShape.lineTo(2.05, 0.82);  // hood slope
  hullShape.lineTo(2.26, 0.56);  // nose cone
  hullShape.lineTo(2.16, 0.24);  // front splitter
  hullShape.lineTo(-2.15, 0.28);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.07,
    bevelSegments: 3,
  });
  // Rotate so shape +X maps to -Z (forward) and depth centers on X=0
  hullGeo.translate(0, 0, -0.86);
  hullGeo.rotateY(Math.PI / 2);
  const hullMesh = new THREE.Mesh(hullGeo, paintMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyGroup.add(hullMesh);

  // 2. Sculpted hood bulge for strong clearcoat reflection highlights facing camera
  const hoodGeo = new THREE.BoxGeometry(1.42, 0.08, 1.38);
  const hood = new THREE.Mesh(hoodGeo, paintMat);
  hood.position.set(0, 0.99, -1.28);
  hood.rotation.x = 0.095;
  hood.castShadow = true;
  bodyGroup.add(hood);

  // 3. Fastback cabin greenhouse (beveled profile)
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.62, 0.96);
  cabinShape.lineTo(-1.02, 1.48); // fastback rear glass
  cabinShape.lineTo(0.18, 1.50);  // roof line
  cabinShape.lineTo(0.95, 0.96);  // raked front windshield
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.38,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.05,
    bevelSegments: 3,
  });
  cabinGeo.translate(0, 0, -0.69);
  cabinGeo.rotateY(Math.PI / 2);
  const cabin = new THREE.Mesh(cabinGeo, accentPaintMat);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  bodyGroup.add(cabin);

  // Glossy painted roof cap panel so clearcoat sparkles from behind
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.05, 1.24), paintMat);
  roofCap.position.set(0, 1.53, 0.36);
  roofCap.castShadow = true;
  bodyGroup.add(roofCap);

  // 4. Windshield, rear window & side glazing (highly reflective HDR glass!)
  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.72), glassMat);
  rearGlass.position.set(0, 1.26, 1.34);
  rearGlass.rotation.x = -0.86;
  bodyGroup.add(rearGlass);

  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.78), glassMat);
  frontGlass.position.set(0, 1.26, -0.62);
  frontGlass.rotation.x = 0.92;
  frontGlass.rotation.y = Math.PI;
  bodyGroup.add(frontGlass);

  const sideWinGeo = new THREE.BoxGeometry(1.57, 0.34, 1.48);
  const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
  sideWin.position.set(0, 1.21, 0.36);
  bodyGroup.add(sideWin);

  // 5. Rear sport wing spoiler (signature chase-cam silhouette!)
  const spoilerWing = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.06, 0.28), accentPaintMat);
  spoilerWing.position.set(0, 1.24, 2.02);
  spoilerWing.rotation.x = 0.14;
  spoilerWing.castShadow = true;
  bodyGroup.add(spoilerWing);

  for (const sx of [-0.56, 0.56]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.18), trimMat);
    strut.position.set(sx, 1.1, 1.98);
    bodyGroup.add(strut);

    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.32), paintMat);
    endplate.position.set(sx > 0 ? 0.85 : -0.85, 1.25, 2.02);
    bodyGroup.add(endplate);
  }

  // 6. Flared wheel arch trim & side skirts
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 2.55), trimMat);
    skirt.position.set(side * 0.96, 0.28, 0.02);
    bodyGroup.add(skirt);

    for (const wz of [-1.32, 1.32]) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(0.41, 0.055, 8, 16, Math.PI),
        trimMat,
      );
      arch.rotation.y = Math.PI / 2;
      arch.position.set(side * 0.96, 0.36, wz);
      bodyGroup.add(arch);
    }

    // Side wing mirrors
    const mirrorStem = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.08), trimMat);
    mirrorStem.position.set(side * 0.88, 1.05, -0.58);
    bodyGroup.add(mirrorStem);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.16), paintMat);
    mirrorCap.position.set(side * 0.98, 1.07, -0.55);
    bodyGroup.add(mirrorCap);
  }

  // 7. Rear diffuser, full-width LED tail light bar, chrome badge & license plate
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.22, 0.16), trimMat);
  diffuser.position.set(0, 0.32, 2.22);
  bodyGroup.add(diffuser);

  const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.11, 0.08), brakeLightMat);
  tailStrip.position.set(0, 0.84, 2.23);
  bodyGroup.add(tailStrip);

  for (const sx of [-0.66, 0.66]) {
    const tailLamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.09), brakeLightMat);
    tailLamp.position.set(sx, 0.84, 2.24);
    bodyGroup.add(tailLamp);
  }

  // Chrome emblem bar on rear trunk
  const rearChrome = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.04), chromeMat);
  rearChrome.position.set(0, 0.72, 2.26);
  bodyGroup.add(rearChrome);

  const plateTex = createLicensePlateTexture('HP 01 9009');
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4, metalness: 0.15 });
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.16), plateMat);
  rearPlate.position.set(0, 0.56, 2.29);
  bodyGroup.add(rearPlate);

  // Shared unlit head-and-shoulders photo material (ONE compressed 512x512 texture across all 5 car spots!)
  const carPhotoMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    fog: false,
    toneMapped: false,
    side: THREE.FrontSide,
  });
  const carPhotoMeshes: THREE.Object3D[] = [];
  let carPhotoTex: THREE.CanvasTexture | null = null;
  let carDisposed = false;

  const addCarPhoto = (
    size: number,
    pos: [number, number, number],
    rot: [number, number, number],
    rotOrder: THREE.EulerOrder = 'XYZ',
  ) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), carPhotoMat);
    mesh.rotation.order = rotOrder;
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.visible = false;
    bodyGroup.add(mesh);
    carPhotoMeshes.push(mesh);
  };

  // 1) Front hood (faces forward & up; unmirrored when viewed from the front of the car)
  addCarPhoto(0.96, [0, 1.045, -1.28], [-Math.PI / 2 + 0.095, Math.PI, 0], 'YXZ');

  // 2) Left side door (faces outward -X; unmirrored from driver's left side)
  addCarPhoto(0.58, [-0.996, 0.68, 0.0], [0, -Math.PI / 2, 0], 'XYZ');

  // 3) Right side door (faces outward +X; unmirrored from driver's right side)
  addCarPhoto(0.58, [0.996, 0.68, 0.0], [0, Math.PI / 2, 0], 'XYZ');

  // Load compressed 512x512 photo once (falls back to raw attachment if ever missing)
  const loadCarPhoto = (url: string, allowFallback: boolean) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (carDisposed) return;
      const maxDim = 512;
      const nw = img.naturalWidth || 512;
      const nh = img.naturalHeight || 512;
      const side = Math.min(nw, nh);
      const out = Math.min(maxDim, side);
      const canvas = document.createElement('canvas');
      canvas.width = out;
      canvas.height = out;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      // Preserve square aspect if already 512x512; otherwise crop near top (head & shoulders)
      const sy = nw === nh ? 0 : Math.round((nh - side) * 0.16);
      const sx = nw === nh ? 0 : Math.round((nw - side) * 0.5);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;

      carPhotoTex?.dispose();
      carPhotoTex = tex;
      carPhotoMat.map = tex;
      carPhotoMat.needsUpdate = true;
      carPhotoMeshes.forEach((m) => (m.visible = true));
    };
    img.onerror = () => {
      if (allowFallback && !carDisposed) {
        loadCarPhoto('/assets/aistudio/file_0000000065e0921196bb3e6970ec5c52_adc5b5f4.png', false);
      }
    };
    img.src = url;
  };
  loadCarPhoto('/assets/car_driver_head_512.jpg', true);

  // Twin chrome exhaust tailpipes
  const pipeGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.24, 12);
  pipeGeo.rotateX(Math.PI / 2);
  const exhaustOffsets: THREE.Vector3[] = [];
  for (const sx of [-0.52, 0.52]) {
    const pipe = new THREE.Mesh(pipeGeo, chromeMat);
    pipe.position.set(sx, 0.29, 2.28);
    bodyGroup.add(pipe);
    exhaustOffsets.push(new THREE.Vector3(sx, 0.30, 2.42));
  }

  // 8. Front LED headlamps & grille (visible in puddle planar reflection & start camera orbit!)
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.24, 0.08), trimMat);
  grille.position.set(0, 0.50, -2.26);
  bodyGroup.add(grille);

  for (const sx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.13, 0.08), headlightMat);
    hl.position.set(sx, 0.68, -2.23);
    bodyGroup.add(hl);
  }

  // 9. Four detailed spinning alloy wheels + front steering pivots
  const wheelCoords: Array<{ x: number; z: number; front: boolean }> = [
    { x: -0.92, z: -1.32, front: true },
    { x: 0.92, z: -1.32, front: true },
    { x: -0.92, z: 1.32, front: false },
    { x: 0.92, z: 1.32, front: false },
  ];
  const wheels: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];

  for (const wc of wheelCoords) {
    const pivot = new THREE.Group();
    pivot.position.set(wc.x, 0.36, wc.z);
    const wheel = buildWheel(0.36, 0.26, 0xe0e5eb, 0xdd2222, true);
    pivot.add(wheel);
    root.add(pivot);
    wheels.push(wheel);
    if (wc.front) frontWheelPivots.push(pivot);
  }

  // 10. Soft radial Ambient Occlusion contact shadow directly under the car
  const aoGeo = new THREE.PlaneGeometry(3.0, 5.4);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    map: contactAOTex,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const aoShadow = new THREE.Mesh(aoGeo, aoMat);
  aoShadow.position.set(0, 0.025, 0.04);
  root.add(aoShadow);

  // 11. Lightweight night headlight beams (zero heavy SpotLight shadows!)
  const headlightBeams = new THREE.Group();
  headlightBeams.visible = false;
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3cc,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  for (const sx of [-0.66, 0.66]) {
    const beamGeo = new THREE.ConeGeometry(2.6, 22, 8, 1, true);
    beamGeo.rotateX(-Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(sx, 0.45, -13.2);
    beam.scale.set(0.95, 0.16, 1.0);
    headlightBeams.add(beam);
  }
  root.add(headlightBeams);

  return {
    root,
    bodyGroup,
    paintMaterials: [paintMat, accentPaintMat],
    glassMaterial: glassMat,
    chromeMaterial: chromeMat,
    wheels,
    frontWheelPivots,
    brakeLightMat,
    aoShadow,
    exhaustOffsets,
    headlightBeams,
    dispose: () => {
      carDisposed = true;
      carPhotoTex?.dispose();
      plateTex.dispose();
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          geos.add(m.geometry);
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mats.add(mat));
          } else {
            mats.add(m.material);
          }
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export function createTrafficVehicle(kind: TrafficKind, contactAOTex: THREE.Texture, colorSeed: number): TrafficRig {
  const root = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1d2025, roughness: 0.85, metalness: 0.1 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x13202e, roughness: 0.08, metalness: 0.2, clearcoat: 0.9 });
  const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffd584, emissiveIntensity: 1.6 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7a1111, emissive: 0xe61919, emissiveIntensity: 0.9 });

  let halfWidth = 1.0;
  let halfLength = 2.2;
  let extraTex: THREE.Texture | null = null;

  if (kind === 'truck') {
    halfWidth = 1.24;
    halfLength = 3.65;
    const cabColors = [0xd97706, 0x0f766e, 0xb91c1c, 0xc2410c];
    const bodyColors: Array<[string, string]> = [
      ['#0f5132', '#f59e0b'],
      ['#7c2d12', '#eab308'],
      ['#1e3a5f', '#f97316'],
    ];
    const cabMat = new THREE.MeshPhysicalMaterial({
      color: cabColors[colorSeed % cabColors.length],
      roughness: 0.35,
      metalness: 0.35,
      clearcoat: 0.65,
    });
    const [b1, b2] = bodyColors[colorSeed % bodyColors.length];
    extraTex = createTruckBodyTexture(b1, b2);
    const cargoMat = new THREE.MeshStandardMaterial({ map: extraTex, roughness: 0.68, metalness: 0.1 });

    // Cargo box
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.15, 4.9), cargoMat);
    cargo.position.set(0, 1.98, 1.15);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    root.add(cargo);

    // Arched Indian highway crown canopy over cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.26, 1.75, 2.05), cabMat);
    cab.position.set(0, 1.62, -2.35);
    cab.castShadow = true;
    root.add(cab);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.36, 1.2), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }));
    crown.position.set(0, 2.66, -2.2);
    root.add(crown);

    // Chassis & bumper
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.35, 6.8), trimMat);
    chassis.position.set(0, 0.72, -0.05);
    root.add(chassis);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.62, 0.08), glassMat);
    windshield.position.set(0, 1.94, -3.37);
    root.add(windshield);

    for (const sx of [-0.82, 0.82]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), headlightMat);
      hl.position.set(sx, 0.96, -3.4);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), tailMat);
      tl.position.set(sx, 0.82, 3.62);
      root.add(tl);
    }

    for (const [wx, wz] of [
      [-1.08, -2.35],
      [1.08, -2.35],
      [-1.08, 1.35],
      [1.08, 1.35],
      [-1.08, 2.55],
      [1.08, 2.55],
    ]) {
      const w = buildWheel(0.48, 0.34, 0x9aa2ab, 0x000000, false);
      w.position.set(wx, 0.48, wz);
      root.add(w);
      wheels.push(w);
    }
  } else if (kind === 'van') {
    halfWidth = 1.06;
    halfLength = 2.65;
    const lowerMat = new THREE.MeshPhysicalMaterial({ color: 0x7f1d1d, roughness: 0.34, metalness: 0.35, clearcoat: 0.7 });
    const upperMat = new THREE.MeshPhysicalMaterial({ color: 0xeee6d8, roughness: 0.38, metalness: 0.2, clearcoat: 0.6 });

    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.92, 5.1), lowerMat);
    lower.position.set(0, 0.82, 0);
    lower.castShadow = true;
    root.add(lower);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.96, 4.92), upperMat);
    upper.position.set(0, 1.72, 0.04);
    upper.castShadow = true;
    root.add(upper);

    const windows = new THREE.Mesh(new THREE.BoxGeometry(2.03, 0.56, 4.25), glassMat);
    windows.position.set(0, 1.72, 0.0);
    root.add(windows);

    // Roof luggage rack
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.14, 2.6), trimMat);
    rack.position.set(0, 2.26, 0.4);
    root.add(rack);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.28, 0.95), new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 }));
    bag.position.set(-0.22, 2.46, 0.6);
    root.add(bag);

    for (const sx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), headlightMat);
      hl.position.set(sx, 0.86, -2.56);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.08), tailMat);
      tl.position.set(sx, 0.88, 2.56);
      root.add(tl);
    }

    for (const [wx, wz] of [
      [-0.96, -1.62],
      [0.96, -1.62],
      [-0.96, 1.56],
      [0.96, 1.56],
    ]) {
      const w = buildWheel(0.38, 0.24, 0xcbd5e1, 0x000000, false);
      w.position.set(wx, 0.38, wz);
      root.add(w);
      wheels.push(w);
    }
  } else if (kind === 'suv') {
    halfWidth = 1.02;
    halfLength = 2.3;
    const colors = [0x334155, 0x2d4a3e, 0x4b5563, 0x1e3a5f];
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: colors[colorSeed % colors.length],
      roughness: 0.32,
      metalness: 0.55,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.72, 4.4), bodyMat);
    base.position.set(0, 0.76, 0);
    base.castShadow = true;
    root.add(base);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.72, 2.95), bodyMat);
    cabin.position.set(0, 1.44, 0.38);
    cabin.castShadow = true;
    root.add(cabin);

    const windows = new THREE.Mesh(new THREE.BoxGeometry(1.83, 0.48, 2.52), glassMat);
    windows.position.set(0, 1.46, 0.36);
    root.add(windows);

    // Spare wheel mounted on rear door
    const spare = buildWheel(0.34, 0.2, 0x1c1e22, 0x000000, false);
    spare.rotation.y = Math.PI / 2;
    spare.position.set(0, 1.02, 2.28);
    root.add(spare);

    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headlightMat);
      hl.position.set(sx, 0.82, -2.22);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.08), tailMat);
      tl.position.set(sx, 0.86, 2.22);
      root.add(tl);
    }

    for (const [wx, wz] of [
      [-0.92, -1.35],
      [0.92, -1.35],
      [-0.92, 1.35],
      [0.92, 1.35],
    ]) {
      const w = buildWheel(0.4, 0.26, 0xcbd5e1, 0x000000, false);
      w.position.set(wx, 0.4, wz);
      root.add(w);
      wheels.push(w);
    }
  } else {
    // Compact mountain sedan / hatchback
    halfWidth = 0.94;
    halfLength = 2.08;
    const colors = [0xe2e8f0, 0x2563eb, 0x94a3b8, 0x059669, 0xd97706];
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: colors[colorSeed % colors.length],
      roughness: 0.26,
      metalness: 0.62,
      clearcoat: 0.95,
      clearcoatRoughness: 0.07,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.56, 4.08), bodyMat);
    base.position.set(0, 0.62, 0);
    base.castShadow = true;
    root.add(base);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.54, 2.25), bodyMat);
    cabin.position.set(0, 1.15, 0.16);
    cabin.castShadow = true;
    root.add(cabin);

    const windows = new THREE.Mesh(new THREE.BoxGeometry(1.61, 0.36, 1.98), glassMat);
    windows.position.set(0, 1.16, 0.16);
    root.add(windows);

    for (const sx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.08), headlightMat);
      hl.position.set(sx, 0.68, -2.05);
      root.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.08), tailMat);
      tl.position.set(sx, 0.68, 2.05);
      root.add(tl);
    }

    for (const [wx, wz] of [
      [-0.86, -1.24],
      [0.86, -1.24],
      [-0.86, 1.24],
      [0.86, 1.24],
    ]) {
      const w = buildWheel(0.33, 0.22, 0xd1d5db, 0x000000, false);
      w.position.set(wx, 0.33, wz);
      root.add(w);
      wheels.push(w);
    }
  }

  const aoGeo = new THREE.PlaneGeometry(halfWidth * 2.9, halfLength * 2.35);
  aoGeo.rotateX(-Math.PI / 2);
  const aoShadow = new THREE.Mesh(
    aoGeo,
    new THREE.MeshBasicMaterial({
      map: contactAOTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  aoShadow.position.set(0, 0.024, 0);
  root.add(aoShadow);

  // Lightweight oncoming/forward headlight cones shown only on Level 4 (Raat)
  const headlightBeams = new THREE.Group();
  headlightBeams.visible = false;
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffe8b0,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.ConeGeometry(1.8, 12, 6, 1, true);
  beamGeo.rotateX(-Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0.45, -halfLength - 6.0);
  beam.scale.set(1.1, 0.2, 1.0);
  headlightBeams.add(beam);
  root.add(headlightBeams);

  return {
    root,
    kind,
    wheels,
    aoShadow,
    headlightBeams,
    halfWidth,
    halfLength,
    dispose: () => {
      extraTex?.dispose();
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          geos.add(m.geometry);
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mats.add(mat));
          } else {
            mats.add(m.material);
          }
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export function createHomeLandmark(
  roadWidth: number,
): { root: THREE.Group; setBannerText: (text: string, showHouse: boolean) => void; dispose: () => void } {
  const root = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8b8476, roughness: 0.9, metalness: 0.05 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85, metalness: 0.05 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xa1422e, roughness: 0.78, metalness: 0.1 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffefc2, emissive: 0xffa73b, emissiveIntensity: 2.0 });

  // Stone gate pillars spanning the highway finish
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.2, 1.1), stoneMat);
    pillar.position.set(side * (roadWidth * 0.56), 3.1, 0);
    pillar.castShadow = true;
    root.add(pillar);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.35, 1.4), roofMat);
    cap.position.set(side * (roadWidth * 0.56), 6.35, 0);
    root.add(cap);

    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), glowMat);
    lantern.position.set(side * (roadWidth * 0.56), 6.82, 0);
    root.add(lantern);
  }

  // Overhead arch beam with reusable dynamic banner canvas
  const beam = new THREE.Mesh(new THREE.BoxGeometry(roadWidth * 1.24, 0.7, 0.7), woodMat);
  beam.position.set(0, 5.95, 0);
  root.add(beam);

  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 512;
  bannerCanvas.height = 128;
  const bannerCtx = bannerCanvas.getContext('2d')!;
  drawHomeBanner(bannerCtx, 'FINISH · 3 KM');
  const bannerTex = new THREE.CanvasTexture(bannerCanvas);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  bannerTex.needsUpdate = true;
  let lastBannerText = 'FINISH · 3 KM';

  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.8),
    new THREE.MeshBasicMaterial({ map: bannerTex, fog: false, toneMapped: false }),
  );
  banner.position.set(0, 5.95, 0.38);
  root.add(banner);

  // Cozy hillside mountain home overlooking the right shoulder (shown on final Level 5 - 9 km)
  const house = new THREE.Group();
  house.position.set(roadWidth * 0.95, 0.2, -10);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(7.4, 4.4, 6.2), new THREE.MeshStandardMaterial({ color: 0xeadbc4, roughness: 0.88 }));
  walls.position.y = 2.2;
  house.add(walls);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.8, 2.8, 4), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 5.6;
  house.add(roof);

  for (const wx of [-1.8, 1.8]) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.3), glowMat);
    win.position.set(wx, 2.5, 3.12);
    house.add(win);
  }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.2), woodMat);
  door.position.set(0, 1.1, 3.12);
  house.add(door);
  house.visible = false;
  root.add(house);

  return {
    root,
    setBannerText: (text: string, showHouse: boolean) => {
      house.visible = showHouse;
      if (text !== lastBannerText) {
        lastBannerText = text;
        drawHomeBanner(bannerCtx, text);
        bannerTex.needsUpdate = true;
      }
    },
    dispose: () => {
      bannerTex.dispose();
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          geos.add(m.geometry);
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mats.add(mat));
          } else {
            mats.add(m.material);
          }
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
