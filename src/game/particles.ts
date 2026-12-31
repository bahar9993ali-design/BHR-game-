import * as THREE from 'three';
import { type ProceduralTexturePack } from './textures';
import { type QualityLevel } from './types';

interface PuffState {
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

/**
 * High-performance pooled particle system for:
 *  - Rear tire dust & wet road spray
 *  - Twin tailpipe exhaust smoke
 *  - Light diagonal mountain rain
 * Quality levels scale active particle counts cleanly for 30+ FPS on mid-range Android.
 */
export class WeatherParticleSystem {
  public readonly group = new THREE.Group();

  private dustGeo: THREE.BufferGeometry;
  private dustPos: Float32Array;
  private dustMat: THREE.PointsMaterial;
  private dustPoints: THREE.Points;
  private dustPool: PuffState[];
  private dustCursor = 0;

  private smokeGeo: THREE.BufferGeometry;
  private smokePos: Float32Array;
  private smokeMat: THREE.PointsMaterial;
  private smokePoints: THREE.Points;
  private smokePool: PuffState[];
  private smokeCursor = 0;

  private rainGeo: THREE.BufferGeometry;
  private rainPos: Float32Array;
  private rainMat: THREE.LineBasicMaterial;
  private rainLines: THREE.LineSegments;
  private readonly maxDust = 22;
  private readonly maxSmoke = 10;
  private readonly maxRain = 80;

  private dustActiveLimit = 12;
  private smokeActiveLimit = 6;
  private rainActiveLimit = 0;

  private emitDustAccum = 0;
  private emitSmokeAccum = 0;
  private enabled = true;
  private rainEnabled = false;

  constructor(textures: ProceduralTexturePack, quality: QualityLevel) {
    // 1. Light Tyre Dust (compact, low to road surface, never blurry blobs near camera)
    this.dustPos = new Float32Array(this.maxDust * 3);
    this.dustPool = [];
    for (let i = 0; i < this.maxDust; i++) {
      this.dustPos[i * 3 + 1] = -999;
      this.dustPool.push({ active: false, life: 0, maxLife: 0.45, vx: 0, vy: 0, vz: 0 });
    }
    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dustMat = new THREE.PointsMaterial({
      map: textures.dustParticle,
      color: 0xd6cbb8,
      size: 0.62,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.group.add(this.dustPoints);

    // 2. Subtle Exhaust Smoke
    this.smokePos = new Float32Array(this.maxSmoke * 3);
    this.smokePool = [];
    for (let i = 0; i < this.maxSmoke; i++) {
      this.smokePos[i * 3 + 1] = -999;
      this.smokePool.push({ active: false, life: 0, maxLife: 0.38, vx: 0, vy: 0, vz: 0 });
    }
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));
    this.smokeMat = new THREE.PointsMaterial({
      map: textures.dustParticle,
      color: 0xdbe2ea,
      size: 0.34,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.smokePoints = new THREE.Points(this.smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.group.add(this.smokePoints);

    // 3. Rain (OFF by default for sunny clear mountain weather)
    this.rainPos = new Float32Array(this.maxRain * 2 * 3);
    for (let i = 0; i < this.maxRain; i++) {
      this.resetRainDrop(i, true);
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    this.setQuality(quality);
  }

  private resetRainDrop(i: number, randomY: boolean): void {
    const x = (Math.random() - 0.5) * 42;
    const y = randomY ? Math.random() * 24 : 20 + Math.random() * 8;
    const z = 8 - Math.random() * 58;
    const base = i * 6;
    this.rainPos[base] = x;
    this.rainPos[base + 1] = y;
    this.rainPos[base + 2] = z;
    this.rainPos[base + 3] = x - 0.14;
    this.rainPos[base + 4] = y - 1.15;
    this.rainPos[base + 5] = z + 0.18;
  }

  public setQuality(q: QualityLevel): void {
    if (q === 'low') {
      this.dustActiveLimit = 12;
      this.smokeActiveLimit = 6;
      this.rainActiveLimit = this.rainEnabled ? 40 : 0;
    } else if (q === 'medium') {
      this.dustActiveLimit = 18;
      this.smokeActiveLimit = 8;
      this.rainActiveLimit = this.rainEnabled ? 60 : 0;
    } else {
      this.dustActiveLimit = this.maxDust;
      this.smokeActiveLimit = this.maxSmoke;
      this.rainActiveLimit = this.rainEnabled ? this.maxRain : 0;
    }
    this.rainGeo.setDrawRange(0, this.rainActiveLimit * 2);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  public setRainEnabled(enabled: boolean, q?: QualityLevel): void {
    this.rainEnabled = enabled;
    this.rainLines.visible = enabled;
    if (q) {
      this.setQuality(q);
    } else {
      this.rainActiveLimit = enabled ? Math.min(this.maxRain, 60) : 0;
      this.rainGeo.setDrawRange(0, this.rainActiveLimit * 2);
    }
  }

  public update(
    dt: number,
    carX: number,
    carYaw: number,
    speedMps: number,
    isGas: boolean,
    exhaustOffsets: THREE.Vector3[],
  ): void {
    if (!this.enabled) return;

    const speedFactor = Math.min(1, speedMps / 24);

    // Emit light road dust strictly behind the rear tyres (only when moving noticeably)
    if (speedMps > 4) {
      const dustRate = 6 + speedFactor * 20;
      this.emitDustAccum += dt * dustRate;
      while (this.emitDustAccum >= 1) {
        this.emitDustAccum -= 1;
        const idx = this.dustCursor % this.dustActiveLimit;
        this.dustCursor++;
        const side = idx % 2 === 0 ? -0.92 : 0.92;
        const p = this.dustPool[idx];
        p.active = true;
        p.life = 0;
        p.maxLife = 0.28 + Math.random() * 0.16;
        p.vx = side * (0.25 + Math.random() * 0.45);
        p.vy = 0.18 + Math.random() * 0.32;
        p.vz = 2.0 + speedMps * 0.26;
        this.dustPos[idx * 3] = carX + side + Math.sin(carYaw) * 0.2;
        this.dustPos[idx * 3 + 1] = 0.10 + Math.random() * 0.08;
        this.dustPos[idx * 3 + 2] = 1.65 + Math.random() * 0.25;
      }
    }

    for (let i = 0; i < this.dustActiveLimit; i++) {
      const p = this.dustPool[i];
      if (!p.active) continue;
      p.life += dt;
      // Hide early before drifting close to camera lens
      if (p.life >= p.maxLife || this.dustPos[i * 3 + 2] > 4.2) {
        p.active = false;
        this.dustPos[i * 3 + 1] = -999;
      } else {
        this.dustPos[i * 3] += p.vx * dt;
        this.dustPos[i * 3 + 1] += p.vy * dt;
        this.dustPos[i * 3 + 2] += p.vz * dt;
        p.vy *= 0.94;
      }
    }
    this.dustGeo.attributes.position.needsUpdate = true;

    // Emit subtle compact exhaust puffs from twin tailpipes
    const smokeRate = isGas ? 12 : 4;
    this.emitSmokeAccum += dt * smokeRate;
    while (this.emitSmokeAccum >= 1) {
      this.emitSmokeAccum -= 1;
      const idx = this.smokeCursor % this.smokeActiveLimit;
      this.smokeCursor++;
      const off = exhaustOffsets[idx % exhaustOffsets.length];
      const p = this.smokePool[idx];
      p.active = true;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.16;
      p.vx = (Math.random() - 0.5) * 0.18;
      p.vy = 0.22 + Math.random() * 0.22;
      p.vz = 1.6 + speedMps * 0.16;
      this.smokePos[idx * 3] = carX + off.x;
      this.smokePos[idx * 3 + 1] = off.y;
      this.smokePos[idx * 3 + 2] = off.z;
    }

    for (let i = 0; i < this.smokeActiveLimit; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife || this.smokePos[i * 3 + 2] > 4.4) {
        p.active = false;
        this.smokePos[i * 3 + 1] = -999;
      } else {
        this.smokePos[i * 3] += p.vx * dt;
        this.smokePos[i * 3 + 1] += p.vy * dt;
        this.smokePos[i * 3 + 2] += p.vz * dt;
      }
    }
    this.smokeGeo.attributes.position.needsUpdate = true;

    // Update falling rain only when enabled
    if (this.rainEnabled && this.rainActiveLimit > 0) {
      const fallSpeed = 24 + speedMps * 0.22;
      const slantZ = 0.18 + speedFactor * 0.42;
      for (let i = 0; i < this.rainActiveLimit; i++) {
        const base = i * 6;
        this.rainPos[base] -= dt * 3.2;
        this.rainPos[base + 1] -= dt * fallSpeed;
        this.rainPos[base + 2] += dt * speedMps * 0.65;
        if (this.rainPos[base + 1] < -1.0 || this.rainPos[base + 2] > 14) {
          this.resetRainDrop(i, false);
        }
        this.rainPos[base + 3] = this.rainPos[base] - 0.14;
        this.rainPos[base + 4] = this.rainPos[base + 1] - 1.15;
        this.rainPos[base + 5] = this.rainPos[base + 2] + slantZ;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.dustGeo.dispose();
    this.dustMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
  }
}
