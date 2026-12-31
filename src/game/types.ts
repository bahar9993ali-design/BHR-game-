export type GamePhase = 'start' | 'playing' | 'paused' | 'won' | 'gameover';

export type QualityLevel = 'low' | 'medium' | 'high';

export type EffectKey =
  | 'displacement'
  | 'clearcoat'
  | 'ao'
  | 'hdriSky'
  | 'roughness'
  | 'planarReflection'
  | 'particles'
  | 'volumetricFog'
  | 'dof'
  | 'colorGrading';

export interface EffectDefinition {
  id: EffectKey;
  number: string;
  name: string;
  romanUrdu: string;
}

export const EFFECT_DEFINITIONS: EffectDefinition[] = [
  {
    id: 'displacement',
    number: '01',
    name: 'Displacement Map',
    romanUrdu: 'Pahad ki chattan par asli gehrai aur ubhar paida karta hai.',
  },
  {
    id: 'clearcoat',
    number: '02',
    name: 'Clearcoat Paint',
    romanUrdu: 'Gaadi ke paint par sheeshe jaisi chamakdar polish lagata hai.',
  },
  {
    id: 'ao',
    number: '03',
    name: 'Ambient Occlusion',
    romanUrdu: 'Gaadi ke neeche aur dararon mein narm gehri parchai deta hai.',
  },
  {
    id: 'hdriSky',
    number: '04',
    name: 'HDRI Sky & Reflections',
    romanUrdu: 'Asman ki asli roshni aur chamak gaadi aur sheeshon par dalta hai.',
  },
  {
    id: 'roughness',
    number: '05',
    name: 'Roughness Map',
    romanUrdu: 'Khushk sarak par geele chamakdar dhabbe alag dikhata hai.',
  },
  {
    id: 'planarReflection',
    number: '06',
    name: 'Planar Reflection',
    romanUrdu: 'Sarak ke pani mein gaadi aur asman ka asli aks dikhata hai.',
  },
  {
    id: 'particles',
    number: '07',
    name: 'Particle System',
    romanUrdu: 'Tyre ke peeche halki dhool aur halka exhaust dhuan dikhata hai.',
  },
  {
    id: 'volumetricFog',
    number: '08',
    name: 'Volumetric Fog & Shafts',
    romanUrdu: 'Wadi mein tairti dhund aur dhoop ki kiranen dikhata hai.',
  },
  {
    id: 'dof',
    number: '09',
    name: 'Depth of Field',
    romanUrdu: 'Gaadi saaf aur door ke pahad narm blur dikhata hai.',
  },
  {
    id: 'colorGrading',
    number: '10',
    name: 'Color Grading',
    romanUrdu: 'Poori screen ko garam cinematic film jaisa rang deta hai.',
  },
];

export type EffectsState = Record<EffectKey, boolean>;

export const DEFAULT_EFFECTS: EffectsState = {
  displacement: true,
  clearcoat: true,
  ao: true,
  hdriSky: true,
  roughness: true,
  planarReflection: false,
  particles: true,
  volumetricFog: false,
  dof: false,
  colorGrading: true,
};

export interface ControlsState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  levelId: number;
  levelName: string;
  totalKm: number;
  isNight: boolean;
  isRain: boolean;
  isSlippery: boolean;
  isFinalHome: boolean;
  speedKmh: number;
  distanceM: number;
  totalDistanceM: number;
  lives: number;
  maxLives: number;
  elapsedSec: number;
  nearMisses: number;
  hits: number;
  gear: string;
  fps: number;
  invulnActive: boolean;
  warningText: string;
  bestTimeSec: number | null;
}

export const TOTAL_DISTANCE_M = 9000;
export const MAX_LIVES = 3;
