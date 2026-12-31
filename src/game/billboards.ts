import * as THREE from 'three';

const PHOTO_COMPRESSED_URL = '/assets/driver_photo_512.jpg';
const PHOTO_FALLBACK_URL = '/assets/aistudio/file_0000000069409211ba9d5daf48b4185a_58eb397f.png';

// Exact photo aspect ratio from original 1199x1312 -> 468x512 (zero stretching!)
const PHOTO_WIDTH = 5.2;
const PHOTO_HEIGHT = PHOTO_WIDTH * (512 / 468); // ~5.689 m

interface BillboardSlot {
  group: THREE.Group;
  labelMesh: THREE.Mesh;
  labelMat: THREE.MeshBasicMaterial;
  currentKm: number;
}

function createKmLabelTexture(km: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#11151b';
  ctx.fillRect(0, 0, 256, 80);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 74);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${km} KM`, 128, 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight pooled roadside billboards (2 reusable 3D slots, ONE single shared 512px photo texture).
 * Placed on the valley side of the road facing the driver at every 1 km (1, 2, 3... up to level end).
 * Uses MeshBasicMaterial({ fog: false, toneMapped: false }) so the face stays completely unchanged:
 * no stretching, no fog, no blur, and no lighting/color filter distortion.
 */
export class PhotoBillboardManager {
  public readonly group = new THREE.Group();
  private sharedPhotoTex: THREE.Texture | null = null;
  private photoMat: THREE.MeshBasicMaterial;
  private frameMat: THREE.MeshBasicMaterial;
  private poleMat: THREE.MeshBasicMaterial;
  private slots: BillboardSlot[] = [];
  private labelCache = new Map<number, THREE.CanvasTexture>();
  private sharedGeos: THREE.BufferGeometry[] = [];
  private textureListeners: Array<(tex: THREE.Texture) => void> = [];
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.photoMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      fog: false,
      toneMapped: false,
      side: THREE.FrontSide,
    });
    this.frameMat = new THREE.MeshBasicMaterial({ color: 0x161b22, fog: false });
    this.poleMat = new THREE.MeshBasicMaterial({ color: 0x2a313b, fog: false });

    const photoGeo = new THREE.PlaneGeometry(PHOTO_WIDTH, PHOTO_HEIGHT);
    const frameGeo = new THREE.BoxGeometry(PHOTO_WIDTH + 0.42, PHOTO_HEIGHT + 0.42, 0.24);
    const poleGeo = new THREE.CylinderGeometry(0.14, 0.17, 4.4, 6);
    const labelGeo = new THREE.PlaneGeometry(3.5, 1.08);
    const labelBackGeo = new THREE.BoxGeometry(3.68, 1.24, 0.18);
    this.sharedGeos.push(photoGeo, frameGeo, poleGeo, labelGeo, labelBackGeo);

    // Build 2 reusable billboard slots (handles up to 2 simultaneously visible km marks!)
    for (let i = 0; i < 2; i++) {
      const root = new THREE.Group();
      root.visible = false;

      // Twin dark support poles anchored right into the roadside ground (y = 0)
      for (const px of [-1.75, 1.75]) {
        const pole = new THREE.Mesh(poleGeo, this.poleMat);
        pole.position.set(px, 2.2, -0.14);
        root.add(pole);
      }

      // Frame backing behind the photo
      const frame = new THREE.Mesh(frameGeo, this.frameMat);
      frame.position.set(0, 6.25, -0.14);
      root.add(frame);

      // Untouched driver photo facing +Z (directly toward the approaching driver!)
      const photoMesh = new THREE.Mesh(photoGeo, this.photoMat);
      photoMesh.position.set(0, 6.25, 0.01);
      photoMesh.renderOrder = 3;
      root.add(photoMesh);

      // KM plate mounted directly below the photo frame
      const labelBack = new THREE.Mesh(labelBackGeo, this.frameMat);
      labelBack.position.set(0, 2.75, -0.06);
      root.add(labelBack);

      const labelMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        fog: false,
        toneMapped: false,
      });
      const labelMesh = new THREE.Mesh(labelGeo, labelMat);
      labelMesh.position.set(0, 2.75, 0.04);
      labelMesh.renderOrder = 3;
      root.add(labelMesh);

      this.group.add(root);
      this.slots.push({ group: root, labelMesh, labelMat, currentKm: -1 });
    }

    scene.add(this.group);
    this.loadPhotoOnce(PHOTO_COMPRESSED_URL, true);
  }

  private loadPhotoOnce(url: string, allowFallback: boolean): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (this.disposed) return;

      // Guarantee max 512px texture preserving exact original aspect ratio (zero stretching!)
      const maxDim = 512;
      const nw = img.naturalWidth || 468;
      const nh = img.naturalHeight || 512;
      const scale = Math.min(1, maxDim / Math.max(nw, nh));
      const tw = Math.max(1, Math.round(nw * scale));
      const th = Math.max(1, Math.round(nh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = tw;
      canvas.height = th;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, tw, th);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;

      this.sharedPhotoTex?.dispose();
      this.sharedPhotoTex = tex;
      this.photoMat.map = tex;
      this.photoMat.needsUpdate = true;
      this.textureListeners.forEach((cb) => cb(tex));
    };
    img.onerror = () => {
      if (allowFallback && !this.disposed) {
        this.loadPhotoOnce(PHOTO_FALLBACK_URL, false);
      }
    };
    img.src = url;
  }

  public onPhotoTextureReady(cb: (tex: THREE.Texture) => void): void {
    if (this.sharedPhotoTex) {
      cb(this.sharedPhotoTex);
    } else {
      this.textureListeners.push(cb);
    }
  }

  private getLabelTexture(km: number): THREE.CanvasTexture {
    let tex = this.labelCache.get(km);
    if (!tex) {
      tex = createKmLabelTexture(km);
      this.labelCache.set(km, tex);
    }
    return tex;
  }

  /**
   * Positions billboards along the valley side of the road at every 1 km (1, 2, 3... totalKm).
   * distanceScale matches engine's `distanceM += worldSpeed * dt * 1.72` so billboards pass smoothly at road speed.
   */
  public update(
    distanceM: number,
    totalKm: number,
    roadHalf: number,
    getCurveOffsetX: (z: number) => number,
    getRoadCurveSlope: (z: number) => number,
    distanceScale = 1.72,
  ): void {
    // Find up to 2 upcoming/just-passed km marks inside the visible horizon window
    const visibleKms: Array<{ km: number; z: number }> = [];
    for (let km = 1; km <= totalKm; km++) {
      const distRemaining = km * 1000 - distanceM;
      const z = -(distRemaining / distanceScale);
      if (z <= 12 && z >= -220) {
        visibleKms.push({ km, z });
      }
    }

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const entry = visibleKms[i];
      if (!entry) {
        slot.group.visible = false;
        continue;
      }

      if (slot.currentKm !== entry.km) {
        slot.currentKm = entry.km;
        slot.labelMat.map = this.getLabelTexture(entry.km);
        slot.labelMat.needsUpdate = true;
      }

      const cx = getCurveOffsetX(entry.z) + roadHalf + 3.45;
      slot.group.position.set(cx, 0, entry.z);
      // Face approaching driver squarely with a slight inward angle toward the lane
      slot.group.rotation.y = Math.atan(getRoadCurveSlope(entry.z)) - 0.14;
      slot.group.visible = true;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.sharedPhotoTex?.dispose();
    this.sharedPhotoTex = null;
    this.labelCache.forEach((t) => t.dispose());
    this.labelCache.clear();
    this.sharedGeos.forEach((g) => g.dispose());
    this.slots.forEach((s) => s.labelMat.dispose());
    this.photoMat.dispose();
    this.frameMat.dispose();
    this.poleMat.dispose();
  }
}
