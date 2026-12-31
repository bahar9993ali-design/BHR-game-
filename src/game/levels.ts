import { type TrafficKind } from './models';

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  distanceKm: number;
  distanceM: number;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  bgColor: number;
  fogColor: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  rimColor: number;
  rimIntensity: number;
  valleyTint: number;
  exposure: number;
  isNight: boolean;
  isRain: boolean;
  slipperyRoad: boolean;
  gripFactor: number; // 1.0 = normal dry grip, lower = wet slide
  curveScale: number; // 1.0 = normal bends, >1.4 = sharp ghat hairpins
  spawnMinSec: number;
  spawnMaxSec: number;
  maxTrafficLow: number;
  maxTrafficMed: number;
  maxTrafficHigh: number;
  trafficPool: TrafficKind[];
  fallenRocks: boolean;
  rockSpawnMinSec: number;
  rockSpawnMaxSec: number;
  isFinalHome: boolean;
}

export const LEVELS: LevelConfig[] = [
  {
    id: 1,
    name: 'Pahari subah',
    subtitle: 'Light traffic, crisp morning pass',
    distanceKm: 3,
    distanceM: 3000,
    skyTop: 0x1044b8,
    skyMid: 0x337be0,
    skyHorizon: 0x8bc0ec,
    bgColor: 0x6da6dc,
    fogColor: 0xa8cce8,
    hemiSky: 0xbde0ff,
    hemiGround: 0x76705d,
    hemiIntensity: 1.15,
    keyColor: 0xfff9f0,
    keyIntensity: 2.25,
    rimColor: 0x9ac6f5,
    rimIntensity: 0.65,
    valleyTint: 0xffffff,
    exposure: 0.92,
    isNight: false,
    isRain: false,
    slipperyRoad: false,
    gripFactor: 1.0,
    curveScale: 0.78,
    spawnMinSec: 2.1,
    spawnMaxSec: 3.1,
    maxTrafficLow: 3,
    maxTrafficMed: 4,
    maxTrafficHigh: 5,
    trafficPool: ['sedan', 'suv', 'sedan', 'truck'],
    fallenRocks: false,
    rockSpawnMinSec: 99,
    rockSpawnMaxSec: 99,
    isFinalHome: false,
  },
  {
    id: 2,
    name: 'Jungle road',
    subtitle: 'More cars and heavy hill trucks',
    distanceKm: 5,
    distanceM: 5000,
    skyTop: 0x144e8c,
    skyMid: 0x3a82a8,
    skyHorizon: 0x96cbb5,
    bgColor: 0x689e92,
    fogColor: 0x8fb8a8,
    hemiSky: 0xbde8d5,
    hemiGround: 0x455c3c,
    hemiIntensity: 1.15,
    keyColor: 0xfff6e0,
    keyIntensity: 2.1,
    rimColor: 0x86c4a8,
    rimIntensity: 0.65,
    valleyTint: 0xb8f0b8,
    exposure: 0.94,
    isNight: false,
    isRain: false,
    slipperyRoad: false,
    gripFactor: 1.0,
    curveScale: 1.0,
    spawnMinSec: 1.15,
    spawnMaxSec: 1.9,
    maxTrafficLow: 5,
    maxTrafficMed: 6,
    maxTrafficHigh: 8,
    trafficPool: ['truck', 'sedan', 'truck', 'van', 'suv', 'truck'],
    fallenRocks: false,
    rockSpawnMinSec: 99,
    rockSpawnMaxSec: 99,
    isFinalHome: false,
  },
  {
    id: 3,
    name: 'Barish',
    subtitle: 'Slippery wet road and light rain',
    distanceKm: 6,
    distanceM: 6000,
    skyTop: 0x26384d,
    skyMid: 0x445e78,
    skyHorizon: 0x7a96b0,
    bgColor: 0x58728a,
    fogColor: 0x7b94aa,
    hemiSky: 0x9bb8d4,
    hemiGround: 0x424a52,
    hemiIntensity: 1.2,
    keyColor: 0xdce8f8,
    keyIntensity: 1.65,
    rimColor: 0x8ea8c4,
    rimIntensity: 0.72,
    valleyTint: 0xbfd4d0,
    exposure: 0.95,
    isNight: false,
    isRain: true,
    slipperyRoad: true,
    gripFactor: 0.42,
    curveScale: 1.12,
    spawnMinSec: 1.35,
    spawnMaxSec: 2.15,
    maxTrafficLow: 4,
    maxTrafficMed: 6,
    maxTrafficHigh: 7,
    trafficPool: ['sedan', 'van', 'truck', 'suv', 'sedan'],
    fallenRocks: false,
    rockSpawnMinSec: 99,
    rockSpawnMaxSec: 99,
    isFinalHome: false,
  },
  {
    id: 4,
    name: 'Raat',
    subtitle: 'Night drive with clear headlights',
    distanceKm: 7,
    distanceM: 7000,
    skyTop: 0x0b1630,
    skyMid: 0x162952,
    skyHorizon: 0x294270,
    bgColor: 0x162544,
    fogColor: 0x1e3052,
    hemiSky: 0x5e82bf,
    hemiGround: 0x2b3040,
    hemiIntensity: 1.35,
    keyColor: 0xaec8ff,
    keyIntensity: 1.1,
    rimColor: 0x6f96db,
    rimIntensity: 0.85,
    valleyTint: 0x8899b5,
    exposure: 1.05,
    isNight: true,
    isRain: false,
    slipperyRoad: false,
    gripFactor: 0.96,
    curveScale: 1.18,
    spawnMinSec: 1.25,
    spawnMaxSec: 2.0,
    maxTrafficLow: 4,
    maxTrafficMed: 6,
    maxTrafficHigh: 7,
    trafficPool: ['sedan', 'truck', 'suv', 'van', 'truck'],
    fallenRocks: false,
    rockSpawnMinSec: 99,
    rockSpawnMaxSec: 99,
    isFinalHome: false,
  },
  {
    id: 5,
    name: 'Khatarnak ghat',
    subtitle: 'Sharp turns, fallen rocks to home',
    distanceKm: 9,
    distanceM: 9000,
    skyTop: 0x1c3a6e,
    skyMid: 0x4b6a94,
    skyHorizon: 0xd9a882,
    bgColor: 0x6a7e96,
    fogColor: 0x9aa4b0,
    hemiSky: 0xb4c8e8,
    hemiGround: 0x665848,
    hemiIntensity: 1.1,
    keyColor: 0xffebd0,
    keyIntensity: 2.15,
    rimColor: 0x98b4d8,
    rimIntensity: 0.72,
    valleyTint: 0xe6ddd0,
    exposure: 0.93,
    isNight: false,
    isRain: false,
    slipperyRoad: false,
    gripFactor: 0.92,
    curveScale: 1.68,
    spawnMinSec: 1.25,
    spawnMaxSec: 1.95,
    maxTrafficLow: 4,
    maxTrafficMed: 6,
    maxTrafficHigh: 8,
    trafficPool: ['truck', 'van', 'suv', 'sedan', 'truck'],
    fallenRocks: true,
    rockSpawnMinSec: 2.8,
    rockSpawnMaxSec: 4.8,
    isFinalHome: true,
  },
];

export interface SavedProgress {
  unlockedLevel: number;
  completedLevels: number[];
  bestTimes: Record<number, number>;
}

const PROGRESS_STORAGE_KEY = 'ghat_drive_progress_v1';

export function loadProgress(): SavedProgress {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return { unlockedLevel: 1, completedLevels: [], bestTimes: {} };
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    const unlockedLevel = Math.min(LEVELS.length, Math.max(1, Number(parsed.unlockedLevel) || 1));
    const completedLevels = Array.isArray(parsed.completedLevels)
      ? parsed.completedLevels.filter((n) => typeof n === 'number' && n >= 1 && n <= LEVELS.length)
      : [];
    const bestTimes: Record<number, number> = {};
    if (parsed.bestTimes && typeof parsed.bestTimes === 'object') {
      for (const [k, v] of Object.entries(parsed.bestTimes)) {
        const id = Number(k);
        const t = Number(v);
        if (id >= 1 && id <= LEVELS.length && t > 0 && Number.isFinite(t)) {
          bestTimes[id] = t;
        }
      }
    }
    return { unlockedLevel, completedLevels, bestTimes };
  } catch {
    return { unlockedLevel: 1, completedLevels: [], bestTimes: {} };
  }
}

export function saveLevelComplete(levelId: number, elapsedSec: number): SavedProgress {
  const prev = loadProgress();
  const nextUnlocked = Math.min(LEVELS.length, Math.max(prev.unlockedLevel, levelId + 1));
  const completedSet = new Set(prev.completedLevels);
  completedSet.add(levelId);
  const bestTimes = { ...prev.bestTimes };
  if (bestTimes[levelId] === undefined || elapsedSec < bestTimes[levelId]) {
    bestTimes[levelId] = Number(elapsedSec.toFixed(2));
  }
  const next: SavedProgress = {
    unlockedLevel: nextUnlocked,
    completedLevels: Array.from(completedSet).sort((a, b) => a - b),
    bestTimes,
  };
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}
