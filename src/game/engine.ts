import * as THREE from 'three';
import { GameAudio } from './audio';
import { PhotoBillboardManager } from './billboards';
import {
  LEVELS,
  loadProgress,
  saveLevelComplete,
  type LevelConfig,
  type SavedProgress,
} from './levels';
import {
  createHomeLandmark,
  createPlayerCar,
  createTrafficVehicle,
  type PlayerCarRig,
  type TrafficKind,
  type TrafficRig,
} from './models';
import { WeatherParticleSystem } from './particles';
import { PostPipeline } from './postprocessing';
import { buildProceduralHdriEnv, createProceduralTextures, type ProceduralTexturePack } from './textures';
import {
  DEFAULT_EFFECTS,
  MAX_LIVES,
  type ControlsState,
  type EffectKey,
  type EffectsState,
  type GamePhase,
  type HudSnapshot,
  type QualityLevel,
} from './types';
import { createMountainWorld, ROAD_HALF, ROAD_WIDTH, type MountainWorld } from './world';

interface ActiveTraffic {
  rig: TrafficRig;
  laneX: number;
  z: number;
  speedMps: number; // positive = oncoming toward player (+Z relative), negative = same direction slower
  isOncoming: boolean;
  countedNearMiss: boolean;
  hitCooldown: number;
}

interface ActiveRock {
  mesh: THREE.Mesh;
  laneX: number;
  z: number;
  radius: number;
  hitCooldown: number;
}

const DISTANCE_SCALE = 1.72;

// Pre-allocated math helpers (zero GC inside animation loop)
const _tmpVec = new THREE.Vector3();

function isSoftwareRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onWebglError: (message: string) => void;
  onProgressUpdate?: (progress: SavedProgress) => void;
}

export class MountainDriveEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private contextLost = false;

  private textures!: ProceduralTexturePack;
  private world!: MountainWorld;
  private playerCar!: PlayerCarRig;
  private particles!: WeatherParticleSystem;
  private post!: PostPipeline;
  private hdriEnv!: ReturnType<typeof buildProceduralHdriEnv>;
  private homeLandmark!: ReturnType<typeof createHomeLandmark>;
  private billboards!: PhotoBillboardManager;
  private audio = new GameAudio();

  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private sceneFog!: THREE.Fog;

  private activeLevel: LevelConfig = LEVELS[0];
  private savedProgress: SavedProgress = loadProgress();

  private traffic: ActiveTraffic[] = [];
  private trafficSpawnTimer = 0.8;
  private spawnCounter = 0;

  // Lightweight shared geometry/material pool for fallen rocks (Level 5: Khatarnak ghat)
  private rockGeo!: THREE.DodecahedronGeometry;
  private rockMat!: THREE.MeshStandardMaterial;
  private rocks: ActiveRock[] = [];
  private rockSpawnTimer = 3.2;

  private phase: GamePhase = 'start';
  private effects: EffectsState = { ...DEFAULT_EFFECTS };
  private quality: QualityLevel = 'low';
  private controls: ControlsState = { left: false, right: false, gas: false, brake: false };

  // Physics state
  private carX = -2.25; // Left lane (Indian left-hand driving!)
  private carVx = 0;
  private carSpeedMps = 0; // Displayed arcade speed (0 .. 46 m/s ~ 165 km/h)
  private carYaw = 0;
  private carRoll = 0;
  private carPitch = 0;
  private wheelSpin = 0;
  private steerAngle = 0;

  private distanceM = 0;
  private lives = MAX_LIVES;
  private elapsedSec = 0;
  private nearMisses = 0;
  private hits = 0;
  private invulnTimer = 0;
  private shakeTimer = 0;
  private warningText = '';
  private warningTimer = 0;
  private bestTimeSec: number | null = null;

  private clock = new THREE.Clock();
  private totalTime = 0;
  private frameId = 0;
  private hudAccum = 0;
  private fpsSamples = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private handleContextLost: ((e: Event) => void) | null = null;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, initialQuality: QualityLevel = 'low') {
    this.container = container;
    this.callbacks = callbacks;
    this.quality = initialQuality;

    this.savedProgress = loadProgress();
    const initialLvl = LEVELS.find((l) => l.id === Math.min(this.savedProgress.unlockedLevel, LEVELS.length)) ?? LEVELS[0];
    this.activeLevel = initialLvl;
    this.bestTimeSec = this.savedProgress.bestTimes[this.activeLevel.id] ?? null;

    try {
      this.initScene();
    } catch (err) {
      this.callbacks.onWebglError(
        err instanceof Error ? err.message : 'Unable to initialize 3D WebGL renderer on this device.',
      );
      return;
    }

    this.attachEvents();
    this.emitHud();
    this.clock.start();
    this.tick();
  }

  private initScene(): void {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'default',
      failIfMajorPerformanceCaveat: false,
    });
    const gl = this.renderer.getContext();
    this.isSoftwareGl = isSoftwareRenderer(gl);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    const enableShadows = !this.isSoftwareGl && this.quality !== 'low';
    this.renderer.shadowMap.enabled = enableShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const dpr = this.computeDpr();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    // WebGL context loss safety: stop loop immediately and show Reload button
    this.handleContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
      this.audio.setMuted(true);
      this.callbacks.onWebglError('Graphics memory ran low and WebGL context was lost. Tap Reload to continue.');
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

    this.scene = new THREE.Scene();
    // Linear fog starts far beyond 95m so car, road, cliff & traffic are 100% crisp and fog-free
    this.sceneFog = new THREE.Fog(0xa8cce8, 95, 420);
    this.scene.fog = this.sceneFog;
    this.scene.background = new THREE.Color(0x6da6dc);

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.3, 650);
    this.camera.position.set(1.6, 3.2, 8.8);
    this.camera.lookAt(-1.2, 1.0, -6.0);

    // Lightweight procedural HDRI sky & PMREM environment reflections
    this.hdriEnv = buildProceduralHdriEnv(this.renderer);
    this.scene.environment = this.hdriEnv.envMap;
    this.scene.add(this.hdriEnv.skyDomeMesh);

    // Crisp sunny Himalayan daylight 3-point lighting rig (key shines onto cliff face!)
    this.hemiLight = new THREE.HemisphereLight(0xbde0ff, 0x76705d, 1.15);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff9f0, 2.25);
    // Align directional light directly with the visible sun in the sky!
    this.keyLight.position.copy(this.hdriEnv.sunDir).multiplyScalar(85);
    this.keyLight.castShadow = !this.isSoftwareGl && this.quality !== 'low';
    const shadowSize = this.quality === 'low' ? 512 : 1024;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 95;
    this.keyLight.shadow.camera.left = -22;
    this.keyLight.shadow.camera.right = 22;
    this.keyLight.shadow.camera.top = 24;
    this.keyLight.shadow.camera.bottom = -24;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);

    // Cool sky fill rim light so cliff & shadows remain open and detailed
    this.rimLight = new THREE.DirectionalLight(0x9ac6f5, 0.65);
    this.rimLight.position.set(-22, 16, 22);
    this.scene.add(this.rimLight);

    // Compact procedural PBR textures (256px keeps Android memory super low while staying crisp)
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso, 256);

    // Mountain pass world (road, displaced cliff, valley pines, yellow-black barriers, puddles, mist)
    this.world = createMountainWorld(this.scene, this.textures, this.quality);

    // Detailed composite player car
    this.playerCar = createPlayerCar(this.textures.carContactAO);
    this.playerCar.root.position.set(this.carX, 0, 0);
    this.scene.add(this.playerCar.root);

    // Finish/Home landmark arch (approaches at level end)
    this.homeLandmark = createHomeLandmark(ROAD_WIDTH);
    this.homeLandmark.root.visible = false;
    this.scene.add(this.homeLandmark.root);

    // Roadside 1-km photo billboards (single reused max-512px texture, untouched face)
    this.billboards = new PhotoBillboardManager(this.scene);

    // Shared fallen-rock geometry & material for Level 5 (Khatarnak ghat)
    this.rockGeo = new THREE.DodecahedronGeometry(0.95, 0);
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0x6f6458,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
    });

    // Pooled weather particle system (light tyre dust & exhaust; rain enabled on Barish level)
    this.particles = new WeatherParticleSystem(this.textures, this.quality);
    this.scene.add(this.particles.group);

    // Lazy-allocated DOF + Color Grading pipeline (zero DepthTexture allocated when DOF is OFF!)
    this.post = new PostPipeline(this.renderer, width, height, this.computePostDpr());

    // Apply initial level theme & seed a distant oncoming truck for lively title view
    this.applyLevelTheme(this.activeLevel);
    this.spawnTrafficVehicle(-48, true, 'truck');

    // Sync initial effect states
    this.applyAllEffects();
  }

  private computeDpr(): number {
    // Strictly cap pixel ratio at 1.0 to prevent Android GPU memory crashes
    return Math.min(window.devicePixelRatio || 1, 1.0);
  }

  private computePostDpr(): number {
    return this.computeDpr();
  }

  private attachEvents(): void {
    const onResize = () => {
      if (this.disposed || this.contextLost || !this.renderer) return;
      const w = Math.max(1, this.container.clientWidth || window.innerWidth);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(this.computeDpr());
      this.renderer.setSize(w, h, false);
      this.post.setSize(w, h, this.computePostDpr());
    };

    window.addEventListener('resize', onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(onResize);
      this.resizeObserver.observe(this.container);
    }
    (this as unknown as { _onResize: () => void })._onResize = onResize;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 75);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.frameId = window.setTimeout(cb, 85);
    }
  }

  private spawnTrafficVehicle(customZ?: number, forceOncoming?: boolean, forceKind?: TrafficKind): void {
    const lvl = this.activeLevel;
    const maxTraffic =
      this.quality === 'low'
        ? lvl.maxTrafficLow
        : this.quality === 'medium'
          ? lvl.maxTrafficMed
          : lvl.maxTrafficHigh;
    if (!customZ && this.traffic.length >= maxTraffic) return;

    const kinds = lvl.trafficPool;
    const kind = forceKind ?? kinds[this.spawnCounter % kinds.length];
    const isOncoming = forceOncoming !== undefined ? forceOncoming : this.spawnCounter % 2 === 0;
    this.spawnCounter++;

    // Ensure safe passable gap — never spawn right beside another vehicle in the opposite lane
    const spawnZ = customZ ?? -165 - Math.random() * 55;
    for (const t of this.traffic) {
      if (Math.abs(t.z - spawnZ) < 28) return;
    }

    // Left lane (-2.4) goes forward same direction; right lane (+2.4) is oncoming with headlights!
    const laneX = isOncoming ? 2.4 : -2.4;
    const rig = createTrafficVehicle(kind, this.textures.carContactAO, this.spawnCounter);
    rig.root.rotation.y = isOncoming ? Math.PI : 0;
    rig.aoShadow.visible = this.effects.ao;
    rig.headlightBeams.visible = lvl.isNight;
    this.scene.add(rig.root);

    const speedMps = isOncoming ? 14 + Math.random() * 8 : -(10 + Math.random() * 7);
    this.traffic.push({
      rig,
      laneX,
      z: spawnZ,
      speedMps,
      isOncoming,
      countedNearMiss: false,
      hitCooldown: 0,
    });
  }

  private clearTraffic(): void {
    for (const t of this.traffic) {
      this.scene.remove(t.rig.root);
      t.rig.dispose();
    }
    this.traffic = [];
  }

  private spawnFallenRock(): void {
    if (!this.activeLevel.fallenRocks || this.rocks.length >= 3) return;
    const laneX = Math.random() < 0.5 ? -2.35 : 2.35;
    const spawnZ = -155 - Math.random() * 45;
    // Keep one lane always passable (never overlap another rock or traffic closely)
    for (const r of this.rocks) {
      if (Math.abs(r.z - spawnZ) < 34) return;
    }
    for (const t of this.traffic) {
      if (Math.abs(t.z - spawnZ) < 24) return;
    }

    const mesh = new THREE.Mesh(this.rockGeo, this.rockMat);
    const scale = 0.85 + Math.random() * 0.45;
    mesh.scale.set(scale * 1.15, scale * 0.85, scale);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    mesh.castShadow = !this.isSoftwareGl;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    this.rocks.push({
      mesh,
      laneX,
      z: spawnZ,
      radius: 0.9 * scale,
      hitCooldown: 0,
    });
  }

  private clearRocks(): void {
    for (const r of this.rocks) {
      this.scene.remove(r.mesh);
    }
    this.rocks = [];
  }

  private showWarning(text: string, duration = 1.6): void {
    this.warningText = text;
    this.warningTimer = duration;
  }

  private applyLevelTheme(lvl: LevelConfig): void {
    if (!this.scene) return;
    this.hdriEnv.setSkyTheme(lvl.skyTop, lvl.skyMid, lvl.skyHorizon, lvl.isNight);
    this.scene.background = new THREE.Color(lvl.bgColor);
    this.sceneFog.color.setHex(lvl.fogColor);
    this.hemiLight.color.setHex(lvl.hemiSky);
    this.hemiLight.groundColor.setHex(lvl.hemiGround);
    this.hemiLight.intensity = lvl.hemiIntensity;
    this.keyLight.color.setHex(lvl.keyColor);
    this.keyLight.intensity = this.effects.hdriSky ? lvl.keyIntensity : lvl.keyIntensity * 0.85;
    this.rimLight.color.setHex(lvl.rimColor);
    this.rimLight.intensity = lvl.rimIntensity;
    this.renderer.toneMappingExposure = lvl.exposure;
    this.post.setExposure(lvl.exposure);

    this.world.setCurveScale(lvl.curveScale);
    this.world.setValleyTint(lvl.valleyTint);
    this.world.setFogColor(lvl.fogColor);

    this.particles.setRainEnabled(lvl.isRain, this.quality);
    this.playerCar.headlightBeams.visible = lvl.isNight;
    for (const t of this.traffic) {
      t.rig.headlightBeams.visible = lvl.isNight;
    }

    const bannerText = lvl.isFinalHome ? `HOME · ${lvl.distanceKm} KM` : `FINISH · ${lvl.distanceKm} KM`;
    this.homeLandmark.setBannerText(bannerText, lvl.isFinalHome);
  }

  private resetRunState(): void {
    this.carX = -2.25;
    this.carVx = 0;
    this.carSpeedMps = 0;
    this.carYaw = 0;
    this.carRoll = 0;
    this.carPitch = 0;
    this.distanceM = 0;
    this.lives = MAX_LIVES;
    this.elapsedSec = 0;
    this.nearMisses = 0;
    this.hits = 0;
    this.invulnTimer = 0;
    this.shakeTimer = 0;
    this.warningText = '';
    this.warningTimer = 0;
    this.bestTimeSec = this.savedProgress.bestTimes[this.activeLevel.id] ?? null;
    this.playerCar.root.visible = true;
    this.homeLandmark.root.visible = false;
    this.clearTraffic();
    this.clearRocks();
    this.applyLevelTheme(this.activeLevel);
    this.spawnTrafficVehicle(-58, true, 'truck');
    this.spawnTrafficVehicle(-110, false, 'sedan');
    this.trafficSpawnTimer = 1.4;
    this.rockSpawnTimer = this.activeLevel.rockSpawnMinSec;
  }

  // -------------------- PUBLIC API FOR REACT HUD --------------------

  public startGame(): void {
    this.startLevel(this.activeLevel.id);
  }

  public startLevel(levelId: number): void {
    const found = LEVELS.find((l) => l.id === levelId) ?? LEVELS[0];
    this.activeLevel = found;
    this.audio.unlock();
    this.resetRunState();
    this.phase = 'playing';
    this.emitHud();
  }

  public previewLevel(levelId: number): void {
    const found = LEVELS.find((l) => l.id === levelId);
    if (!found) return;
    this.activeLevel = found;
    this.bestTimeSec = this.savedProgress.bestTimes[found.id] ?? null;
    this.applyLevelTheme(found);
    this.emitHud();
  }

  public nextLevel(): void {
    const nextId = Math.min(LEVELS.length, this.activeLevel.id + 1);
    this.startLevel(nextId);
  }

  public restartGame(): void {
    this.startLevel(this.activeLevel.id);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.audio.unlock();
      this.phase = 'playing';
      this.clock.getDelta(); // avoid large jump after unpause
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.phase = 'start';
    this.carSpeedMps = 0;
    this.controls = { left: false, right: false, gas: false, brake: false };
    this.homeLandmark.root.visible = false;
    this.emitHud();
  }

  public setControls(next: Partial<ControlsState>): void {
    this.controls = { ...this.controls, ...next };
    if (next.gas || next.left || next.right || next.brake) {
      this.audio.unlock();
    }
  }

  public setEffect(key: EffectKey, enabled: boolean): void {
    this.effects[key] = enabled;
    this.applyAllEffects();
  }

  public setAllEffects(enabled: boolean): void {
    (Object.keys(this.effects) as EffectKey[]).forEach((k) => {
      this.effects[k] = enabled;
    });
    this.applyAllEffects();
  }

  public getEffects(): EffectsState {
    return { ...this.effects };
  }

  public setQuality(q: QualityLevel): void {
    this.quality = q;
    this.world.setQuality(q);
    this.particles.setQuality(q);
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setPixelRatio(this.computeDpr());
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, this.computePostDpr());
    if (!this.isSoftwareGl) {
      const enableShadows = q !== 'low';
      this.renderer.shadowMap.enabled = enableShadows;
      this.keyLight.castShadow = enableShadows;
      const sz = q === 'high' ? 1024 : 512;
      this.keyLight.shadow.mapSize.set(sz, sz);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
    this.applyAllEffects();
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public isMuted(): boolean {
    return this.audio.isMuted();
  }

  private applyAllEffects(): void {
    if (!this.scene) return;

    // 1. Displacement map, 3. AO (rock/road), 5. Roughness map, 6. Planar reflection, 8. Distant valley mist
    this.world.setEffects({
      displacement: this.effects.displacement,
      ao: this.effects.ao,
      roughness: this.effects.roughness,
      planarReflection: this.effects.planarReflection,
      volumetricFog: this.effects.volumetricFog,
    });

    // 2. Clearcoat glossy car paint (MeshPhysicalMaterial)
    for (const pm of this.playerCar.paintMaterials) {
      pm.clearcoat = this.effects.clearcoat ? 1.0 : 0.0;
      pm.clearcoatRoughness = this.effects.clearcoat ? 0.05 : 0.55;
      pm.roughness = this.effects.clearcoat ? 0.24 : 0.62;
      pm.metalness = this.effects.clearcoat ? 0.68 : 0.18;
      pm.envMapIntensity = this.effects.clearcoat ? 1.25 : 0.4;
      pm.needsUpdate = true;
    }

    // 3. Ambient Occlusion under player car & traffic vehicles
    this.playerCar.aoShadow.visible = this.effects.ao;
    for (const t of this.traffic) {
      t.rig.aoShadow.visible = this.effects.ao;
    }

    // 4. HDRI Sky & environment reflections
    this.hdriEnv.skyDomeMesh.visible = this.effects.hdriSky;
    this.scene.environment = this.effects.hdriSky ? this.hdriEnv.envMap : null;
    this.scene.background = new THREE.Color(this.effects.hdriSky ? this.activeLevel.bgColor : 0x5c7288);
    this.playerCar.glassMaterial.envMapIntensity = this.effects.hdriSky ? 1.45 : 0.0;
    this.playerCar.chromeMaterial.envMapIntensity = this.effects.hdriSky ? 1.25 : 0.0;
    this.keyLight.intensity = this.effects.hdriSky ? this.activeLevel.keyIntensity : this.activeLevel.keyIntensity * 0.85;
    this.hemiLight.intensity = this.effects.hdriSky ? this.activeLevel.hemiIntensity : this.activeLevel.hemiIntensity * 1.1;

    // 7. Particle system (light tyre dust & exhaust; rain only active on Barish level)
    this.particles.setEnabled(this.effects.particles);
    this.particles.setRainEnabled(this.activeLevel.isRain, this.quality);

    // 8. Distant mountain haze ONLY — road, car, cliff & traffic remain 100% fog-free
    this.sceneFog.color.setHex(this.activeLevel.fogColor);
    if (this.effects.volumetricFog) {
      this.sceneFog.near = 95;
      this.sceneFog.far = 420;
    } else {
      this.sceneFog.near = 500;
      this.sceneFog.far = 900;
    }

    // 9 & 10. Depth of Field (far mountains only, zero blur inside 80m) + natural Color Grading
    const dofStrength = this.quality === 'low' ? 0.55 : 0.85;
    this.post.setEffects(this.effects.dof, this.effects.colorGrading, dofStrength);
    this.post.setExposure(this.activeLevel.exposure);
  }

  // -------------------- MAIN LOOP --------------------

  private tick = (): void => {
    if (this.disposed || this.contextLost) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.totalTime += dt;

    // Track FPS smoothly
    this.fpsSamples++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.65) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsTimer);
      this.fpsSamples = 0;
      this.fpsTimer = 0;
    }

    this.stepSimulation(dt);
    this.updateCamera(dt);

    // Update sky dome shader clouds
    const skyMat = this.hdriEnv.skyDomeMesh.material as THREE.ShaderMaterial;
    skyMat.uniforms.uTime.value = this.totalTime;

    // Update planar reflection mirror camera inside puddles (hides puddles during mirror pass)
    this.world.updateReflection(this.renderer, this.scene, this.camera);

    // Render scene through single-pass DOF + Color Grading + ACES pipeline
    const focusDist = this.camera.position.distanceTo(this.playerCar.root.position);
    this.post.setCameraParams(this.camera.near, this.camera.far, focusDist);
    this.post.render(this.renderer, this.scene, this.camera);

    // Throttle HUD React updates to ~15 Hz so React never causes frame drops
    this.hudAccum += dt;
    if (this.hudAccum >= 0.066) {
      this.hudAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private stepSimulation(dt: number): void {
    const isPlaying = this.phase === 'playing';
    const isStart = this.phase === 'start';

    if (this.warningTimer > 0) {
      this.warningTimer -= dt;
      if (this.warningTimer <= 0) this.warningText = '';
    }
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    // Gentle showcase cruise on start screen so world feels alive immediately
    let worldSpeed = 0;
    if (isStart) {
      worldSpeed = 6.5;
      this.carX = -1.6 + Math.sin(this.totalTime * 0.45) * 0.6;
      this.carYaw = THREE.MathUtils.damp(this.carYaw, -Math.cos(this.totalTime * 0.45) * 0.04, 5, dt);
      this.carRoll = 0;
      this.carPitch = 0;
      this.wheelSpin -= worldSpeed * dt * 2.6;
      this.playerCar.brakeLightMat.emissiveIntensity = 0.7;
    } else if (isPlaying) {
      this.elapsedSec += dt;
      if (this.invulnTimer > 0) {
        this.invulnTimer = Math.max(0, this.invulnTimer - dt);
        this.playerCar.root.visible = Math.floor(this.invulnTimer * 14) % 2 === 0;
      } else {
        this.playerCar.root.visible = true;
      }

      // Smooth mountain driving physics (slippery wet grip on Level 3: Barish)
      const grip = this.activeLevel.gripFactor;
      const maxSpeedMps = 45; // ~162 km/h displayed
      const accel = this.controls.gas ? (this.activeLevel.slipperyRoad ? 16.5 : 18.5) : 0;
      const brakeDecel = this.controls.brake ? (this.activeLevel.slipperyRoad ? 20.5 : 30.0) : 0;
      const drag = 3.2 + this.carSpeedMps * 0.09;

      if (this.controls.gas) {
        this.carSpeedMps += accel * dt;
      } else if (this.controls.brake) {
        this.carSpeedMps -= brakeDecel * dt;
      } else {
        // Light natural coasting forward roll (keeps mobile driving fun & responsive)
        this.carSpeedMps -= drag * dt;
      }
      this.carSpeedMps = THREE.MathUtils.clamp(this.carSpeedMps, 0, maxSpeedMps);

      // Steering input with grip-scaled damping so Barish feels playfully slippery
      const steerInput = (this.controls.right ? 1 : 0) - (this.controls.left ? 1 : 0);
      const speedSteerFactor = 0.48 + Math.min(1, this.carSpeedMps / 22) * 0.68;
      const targetVx = steerInput * (this.activeLevel.slipperyRoad ? 8.3 : 7.8) * speedSteerFactor;
      const steerDamp = (steerInput === 0 ? 10 : 7.5) * grip;
      this.carVx = THREE.MathUtils.damp(this.carVx, targetVx, steerDamp, dt);
      this.carX += this.carVx * dt;

      // Cliff wall (left) & Yellow-black parapet barrier (right) boundaries
      const minX = -ROAD_HALF + 1.25;
      const maxX = ROAD_HALF - 1.25;
      if (this.carX < minX) {
        this.carX = minX;
        if (this.carVx < -1.8 && this.carSpeedMps > 6) {
          this.carSpeedMps *= 0.9;
          this.shakeTimer = 0.16;
          this.audio.playImpact(false);
          this.showWarning('Cliff wall!');
        }
        this.carVx = Math.max(0, this.carVx);
      } else if (this.carX > maxX) {
        this.carX = maxX;
        if (this.carVx > 1.8 && this.carSpeedMps > 6) {
          this.carSpeedMps *= 0.9;
          this.shakeTimer = 0.16;
          this.audio.playImpact(false);
          this.showWarning('Barrier!');
        }
        this.carVx = Math.min(0, this.carVx);
      }

      // Expressive chassis tilt kinematics
      this.steerAngle = THREE.MathUtils.damp(this.steerAngle, -steerInput * 0.34, 12, dt);
      this.carYaw = THREE.MathUtils.damp(this.carYaw, -this.carVx * 0.036, 9, dt);
      this.carRoll = THREE.MathUtils.damp(this.carRoll, this.carVx * 0.015, 9, dt);
      const targetPitch = this.controls.brake ? 0.036 : this.controls.gas ? -0.022 : 0;
      this.carPitch = THREE.MathUtils.damp(this.carPitch, targetPitch, 8, dt);

      this.playerCar.brakeLightMat.emissiveIntensity = this.controls.brake ? 4.2 : 0.85;
      worldSpeed = this.carSpeedMps;
      this.wheelSpin -= worldSpeed * dt * 2.8;

      // Arcade distance scale synced with roadside 1-km photo billboards
      this.distanceM += worldSpeed * dt * DISTANCE_SCALE;
      if (this.distanceM >= this.activeLevel.distanceM) {
        this.distanceM = this.activeLevel.distanceM;
        this.phase = 'won';
        this.playerCar.root.visible = true;
        this.audio.playWin();
        this.savedProgress = saveLevelComplete(this.activeLevel.id, this.elapsedSec);
        this.bestTimeSec = this.savedProgress.bestTimes[this.activeLevel.id] ?? this.elapsedSec;
        this.callbacks.onProgressUpdate?.(this.savedProgress);
        this.emitHud();
      }
    } else if (this.phase === 'won' || this.phase === 'gameover') {
      this.carSpeedMps = THREE.MathUtils.damp(this.carSpeedMps, 0, 2.5, dt);
      worldSpeed = this.carSpeedMps;
      this.wheelSpin -= worldSpeed * dt * 2.8;
    }

    // Update car transforms & wheel pivots
    this.playerCar.root.position.set(this.carX, 0, 0);
    this.playerCar.root.rotation.y = this.carYaw;
    this.playerCar.bodyGroup.rotation.z = this.carRoll;
    this.playerCar.bodyGroup.rotation.x = this.carPitch;
    this.playerCar.frontWheelPivots.forEach((p) => (p.rotation.y = this.steerAngle));
    this.playerCar.wheels.forEach((w) => (w.rotation.x = this.wheelSpin));

    // Update winding mountain road world
    if (this.phase !== 'paused') {
      this.world.update(this.distanceM, this.totalTime, dt, worldSpeed);
      this.particles.update(
        dt,
        this.carX,
        this.carYaw,
        worldSpeed,
        isPlaying && this.controls.gas,
        this.playerCar.exhaustOffsets,
      );
    }

    // Approach the Finish / Home landmark arch over the final 260 m
    const distRemaining = this.activeLevel.distanceM - this.distanceM;
    if (distRemaining < 260 && this.phase !== 'start') {
      this.homeLandmark.root.visible = true;
      const archZ = -distRemaining / DISTANCE_SCALE;
      this.homeLandmark.root.position.set(this.world.getCurveOffsetX(archZ), 0, archZ);
      this.homeLandmark.root.rotation.y = Math.atan(this.world.getRoadCurveSlope(archZ));
    } else {
      this.homeLandmark.root.visible = false;
    }

    // Update roadside 1-km photo billboards on valley side facing the driver
    if (this.phase !== 'start') {
      this.billboards.update(
        this.distanceM,
        this.activeLevel.distanceKm,
        ROAD_HALF,
        this.world.getCurveOffsetX,
        this.world.getRoadCurveSlope,
        DISTANCE_SCALE,
      );
    } else {
      this.billboards.group.children.forEach((c) => (c.visible = false));
    }

    // Traffic AI update & collision detection
    if (isPlaying || isStart) {
      this.trafficSpawnTimer -= dt;
      if (this.trafficSpawnTimer <= 0) {
        this.spawnTrafficVehicle();
        const span = Math.max(0.2, this.activeLevel.spawnMaxSec - this.activeLevel.spawnMinSec);
        this.trafficSpawnTimer = this.activeLevel.spawnMinSec + Math.random() * span;
      }

      for (let i = this.traffic.length - 1; i >= 0; i--) {
        const t = this.traffic[i];
        if (t.hitCooldown > 0) t.hitCooldown -= dt;

        // Relative velocity along Z (+Z is toward camera)
        t.z += (worldSpeed + t.speedMps) * dt;
        const cx = this.world.getCurveOffsetX(t.z) + t.laneX;
        const slope = this.world.getRoadCurveSlope(t.z);
        t.rig.root.position.set(cx, 0, t.z);
        t.rig.root.rotation.y = (t.isOncoming ? Math.PI : 0) + Math.atan(slope);

        const wRot = dt * (t.isOncoming ? -12 : 9);
        for (const w of t.rig.wheels) w.rotation.x += wRot;

        // Collision check during gameplay
        if (isPlaying && t.hitCooldown <= 0) {
          const dx = Math.abs(this.carX - t.laneX);
          const dz = Math.abs(t.z);
          const hitW = t.rig.halfWidth + 0.78;
          const hitL = t.rig.halfLength + 1.85;

          if (dx < hitW && dz < hitL) {
            t.hitCooldown = 1.2;
            if (this.invulnTimer <= 0) {
              this.lives -= 1;
              this.hits += 1;
              this.invulnTimer = 2.0;
              this.shakeTimer = 0.42;
              this.carSpeedMps *= 0.42;
              this.carVx = this.carX < t.laneX ? -5.0 : 5.0;
              this.audio.playImpact(true);
              this.showWarning(this.lives > 0 ? 'Crash! 1 life lost' : 'Out of lives!', 1.8);

              if (this.lives <= 0) {
                this.lives = 0;
                this.phase = 'gameover';
                this.playerCar.root.visible = true;
                this.emitHud();
              }
            }
          } else if (!t.countedNearMiss && t.z > 2.2 && t.z < 5.2 && dx < hitW + 1.35) {
            t.countedNearMiss = true;
            this.nearMisses += 1;
          }
        }

        // Remove passed vehicles cleanly
        if (t.z > 26 || t.z < -260) {
          this.scene.remove(t.rig.root);
          t.rig.dispose();
          this.traffic.splice(i, 1);
        }
      }
    }

    // Fallen rocks hazard update & collision (Level 5: Khatarnak ghat)
    if (isPlaying && this.activeLevel.fallenRocks) {
      this.rockSpawnTimer -= dt;
      if (this.rockSpawnTimer <= 0) {
        this.spawnFallenRock();
        const span = Math.max(0.4, this.activeLevel.rockSpawnMaxSec - this.activeLevel.rockSpawnMinSec);
        this.rockSpawnTimer = this.activeLevel.rockSpawnMinSec + Math.random() * span;
      }

      for (let i = this.rocks.length - 1; i >= 0; i--) {
        const r = this.rocks[i];
        if (r.hitCooldown > 0) r.hitCooldown -= dt;
        r.z += worldSpeed * dt;
        const cx = this.world.getCurveOffsetX(r.z) + r.laneX;
        r.mesh.position.set(cx, r.radius * 0.62, r.z);

        if (r.hitCooldown <= 0 && this.invulnTimer <= 0) {
          const dx = Math.abs(this.carX - r.laneX);
          const dz = Math.abs(r.z);
          if (dx < r.radius + 0.72 && dz < r.radius + 1.55) {
            r.hitCooldown = 1.2;
            this.lives -= 1;
            this.hits += 1;
            this.invulnTimer = 2.0;
            this.shakeTimer = 0.4;
            this.carSpeedMps *= 0.48;
            this.carVx = this.carX < r.laneX ? -4.5 : 4.5;
            this.audio.playImpact(true);
            this.showWarning(this.lives > 0 ? 'Fallen rock!' : 'Out of lives!', 1.8);

            if (this.lives <= 0) {
              this.lives = 0;
              this.phase = 'gameover';
              this.playerCar.root.visible = true;
              this.emitHud();
            }
          }
        }

        if (r.z > 24 || r.z < -240) {
          this.scene.remove(r.mesh);
          this.rocks.splice(i, 1);
        }
      }
    }

    // Update procedural Web Audio
    this.audio.update(
      this.carSpeedMps / 45,
      isPlaying,
      this.controls.brake,
      this.activeLevel.isRain && this.effects.particles,
    );
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'start') {
      // Dramatic low-angle 3/4 hero orbit showcasing glossy clearcoat car, cliff displacement, puddles & misty valley!
      const angle = Math.sin(this.totalTime * 0.24) * 0.42;
      const targetX = this.carX + Math.sin(angle) * 6.4;
      const targetY = 2.15 + Math.cos(this.totalTime * 0.35) * 0.18;
      const targetZ = 6.9 + Math.cos(angle) * 1.1;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetX, 3.2, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 3.2, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetZ, 3.2, dt);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
      this.camera.updateProjectionMatrix();
      _tmpVec.set(this.carX * 0.5 + 0.5, 1.05, -7.5);
      this.camera.lookAt(_tmpVec);
      return;
    }

    // Dynamic third-person chase camera with smooth lag, FOV expansion & impact shake
    const speedRatio = Math.min(1, this.carSpeedMps / 45);
    const desiredX = this.carX * 0.82 + this.world.getCurveOffsetX(-18) * 0.08;
    const desiredY = 3.05 + speedRatio * 0.32;
    const desiredZ = 7.45 + speedRatio * 0.9;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredX, 6.2, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredY, 5.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredZ, 6.0, dt);

    if (this.shakeTimer > 0) {
      const mag = this.shakeTimer * 0.45;
      this.camera.position.x += (Math.random() - 0.5) * mag;
      this.camera.position.y += (Math.random() - 0.5) * mag;
    }

    const desiredFov = 56 + speedRatio * 14 + (this.controls.brake ? -3 : 0);
    if (Math.abs(this.camera.fov - desiredFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    _tmpVec.set(
      this.carX * 0.65 + this.world.getCurveOffsetX(-32) * 0.22,
      1.15,
      -12.5,
    );
    this.camera.lookAt(_tmpVec);
  }

  private emitHud(): void {
    const kmh = Math.round(this.carSpeedMps * 3.6);
    let gear = 'N';
    if (kmh > 125) gear = '5';
    else if (kmh > 92) gear = '4';
    else if (kmh > 62) gear = '3';
    else if (kmh > 30) gear = '2';
    else if (kmh > 1) gear = '1';

    this.callbacks.onHudUpdate({
      phase: this.phase,
      levelId: this.activeLevel.id,
      levelName: this.activeLevel.name,
      totalKm: this.activeLevel.distanceKm,
      isNight: this.activeLevel.isNight,
      isRain: this.activeLevel.isRain,
      isSlippery: this.activeLevel.slipperyRoad,
      isFinalHome: this.activeLevel.isFinalHome,
      speedKmh: kmh,
      distanceM: this.distanceM,
      totalDistanceM: this.activeLevel.distanceM,
      lives: this.lives,
      maxLives: MAX_LIVES,
      elapsedSec: this.elapsedSec,
      nearMisses: this.nearMisses,
      hits: this.hits,
      gear,
      fps: this.currentFps,
      invulnActive: this.invulnTimer > 0,
      warningText: this.warningText,
      bestTimeSec: this.bestTimeSec,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    const onResize = (this as unknown as { _onResize?: () => void })._onResize;
    if (onResize) window.removeEventListener('resize', onResize);
    this.resizeObserver?.disconnect();

    this.clearTraffic();
    this.clearRocks();
    this.rockGeo?.dispose();
    this.rockMat?.dispose();
    this.billboards?.dispose();
    this.world?.dispose();
    this.playerCar?.dispose();
    this.homeLandmark?.dispose();
    this.particles?.dispose();
    this.hdriEnv?.dispose();
    this.textures?.dispose();
    this.post?.dispose();
    this.audio?.dispose();

    if (this.renderer) {
      if (this.handleContextLost) {
        this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
        this.handleContextLost = null;
      }
      this.keyLight?.shadow?.map?.dispose();
      this.renderer.dispose();
      this.renderer.domElement.parentNode?.removeChild(this.renderer.domElement);
    }
  }
}
