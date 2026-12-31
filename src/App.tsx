import {
  ArrowRight,
  CheckCircle2,
  Flag,
  Heart,
  Layers,
  Lock,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EffectsDrawer } from './components/EffectsDrawer';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TouchControls } from './components/TouchControls';
import { MountainDriveEngine } from './game/engine';
import { LEVELS, loadProgress, type SavedProgress } from './game/levels';
import { useOfflineReady } from './hooks/useOfflineReady';
import {
  DEFAULT_EFFECTS,
  EFFECT_DEFINITIONS,
  MAX_LIVES,
  type ControlsState,
  type EffectKey,
  type EffectsState,
  type HudSnapshot,
  type QualityLevel,
} from './game/types';

const MARKER_PHOTO_URL = '/assets/driver_photo_64.jpg';
const MARKER_FALLBACK_URL = '/assets/driver_photo_512.jpg';

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ds = Math.floor((sec % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${ds}`;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MountainDriveEngine | null>(null);

  const [progress, setProgress] = useState<SavedProgress>(() => loadProgress());
  const initialLevel =
    LEVELS.find((l) => l.id === Math.min(progress.unlockedLevel, LEVELS.length)) ?? LEVELS[0];

  const [hud, setHud] = useState<HudSnapshot>({
    phase: 'start',
    levelId: initialLevel.id,
    levelName: initialLevel.name,
    totalKm: initialLevel.distanceKm,
    isNight: initialLevel.isNight,
    isRain: initialLevel.isRain,
    isSlippery: initialLevel.slipperyRoad,
    isFinalHome: initialLevel.isFinalHome,
    speedKmh: 0,
    distanceM: 0,
    totalDistanceM: initialLevel.distanceM,
    lives: MAX_LIVES,
    maxLives: MAX_LIVES,
    elapsedSec: 0,
    nearMisses: 0,
    hits: 0,
    gear: 'N',
    fps: 60,
    invulnActive: false,
    warningText: '',
    bestTimeSec: progress.bestTimes[initialLevel.id] ?? null,
  });

  const [effects, setEffects] = useState<EffectsState>({ ...DEFAULT_EFFECTS });
  const [quality, setQuality] = useState<QualityLevel>('low');
  const [effectsOpen, setEffectsOpen] = useState(false);
  const [levelSelectOpen, setLevelSelectOpen] = useState(false);
  const [markerImgSrc, setMarkerImgSrc] = useState(MARKER_PHOTO_URL);
  const [muted, setMuted] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [controls, setControls] = useState<ControlsState>({
    left: false,
    right: false,
    gas: false,
    brake: false,
  });
  const controlsRef = useRef<ControlsState>(controls);
  const { offlineReady, showReadyToast, isOnline, dismissToast } = useOfflineReady();

  // Mount isolated WebGL Three.js engine once in safe Low quality by default
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new MountainDriveEngine(
      el,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onWebglError: (msg) => setWebglError(msg),
        onProgressUpdate: (next) => setProgress(next),
      },
      'low',
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const updateControl = useCallback((key: keyof ControlsState, pressed: boolean) => {
    if (controlsRef.current[key] === pressed) return;
    const next = { ...controlsRef.current, [key]: pressed };
    controlsRef.current = next;
    setControls(next);
    engineRef.current?.setControls({ [key]: pressed });
  }, []);

  // Keyboard controls + quick shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (code === 'ArrowLeft' || code === 'KeyA') updateControl('left', true);
      if (code === 'ArrowRight' || code === 'KeyD') updateControl('right', true);
      if (code === 'ArrowUp' || code === 'KeyW') updateControl('gas', true);
      if (code === 'ArrowDown' || code === 'KeyS' || code === 'Space') updateControl('brake', true);
      if (code === 'KeyE' && !e.repeat) setEffectsOpen((prev) => !prev);
      if ((code === 'Escape' || code === 'KeyP') && !e.repeat) {
        engineRef.current?.togglePause();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA') updateControl('left', false);
      if (code === 'ArrowRight' || code === 'KeyD') updateControl('right', false);
      if (code === 'ArrowUp' || code === 'KeyW') updateControl('gas', false);
      if (code === 'ArrowDown' || code === 'KeyS' || code === 'Space') updateControl('brake', false);
    };

    const clearAll = () => {
      const reset = { left: false, right: false, gas: false, brake: false };
      controlsRef.current = reset;
      setControls(reset);
      engineRef.current?.setControls(reset);
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAll);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAll);
    };
  }, [updateControl]);

  const handleToggleEffect = useCallback((key: EffectKey, enabled: boolean) => {
    setEffects((prev) => ({ ...prev, [key]: enabled }));
    engineRef.current?.setEffect(key, enabled);
  }, []);

  const handleSetAllEffects = useCallback((enabled: boolean) => {
    const next: EffectsState = {
      displacement: enabled,
      clearcoat: enabled,
      ao: enabled,
      hdriSky: enabled,
      roughness: enabled,
      planarReflection: enabled,
      particles: enabled,
      volumetricFog: enabled,
      dof: enabled,
      colorGrading: enabled,
    };
    setEffects(next);
    engineRef.current?.setAllEffects(enabled);
  }, []);

  const handleSetQuality = useCallback((q: QualityLevel) => {
    setQuality(q);
    engineRef.current?.setQuality(q);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleStart = useCallback(() => {
    setEffectsOpen(false);
    setLevelSelectOpen(false);
    engineRef.current?.startGame();
  }, []);

  const handleSelectLevel = useCallback((levelId: number) => {
    setEffectsOpen(false);
    setLevelSelectOpen(false);
    engineRef.current?.startLevel(levelId);
  }, []);

  const handleNextLevel = useCallback(() => {
    setEffectsOpen(false);
    setLevelSelectOpen(false);
    engineRef.current?.nextLevel();
  }, []);

  const distanceKm = (hud.distanceM / 1000).toFixed(2);
  const totalKm = String(hud.totalKm);
  const progressPct = Math.min(100, (hud.distanceM / Math.max(1, hud.totalDistanceM)) * 100);
  const activeEffectCount = EFFECT_DEFINITIONS.filter((d) => effects[d.id]).length;
  const speedPct = Math.min(100, (hud.speedKmh / 162) * 100);
  const activeLevelMeta = LEVELS.find((l) => l.id === hud.levelId) ?? LEVELS[0];
  const hasNextLevel = hud.levelId < LEVELS.length;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#14181f]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full overflow-hidden" />

      {/* WebGL Error / Context Lost Fallback with Reload button */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#14181f]/95 text-center">
          <div className="max-w-sm w-full rounded-2xl bg-[#1b222c] border border-white/14 p-6 space-y-4 shadow-2xl">
            <h1 className="font-display text-2xl font-bold text-white">3D View Interrupted</h1>
            <p className="text-sm text-slate-300 leading-relaxed">{webglError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-display text-base font-bold tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reload
            </button>
          </div>
        </div>
      )}

      {/* Top HUD Bar (always crisp & compact, never blocks central road sightline) */}
      <div className="fixed top-0 left-0 right-0 z-30 pointer-events-none flex items-start justify-between gap-2 p-3 sm:p-4">
        {/* Left side: Lives & Progress bar with 1-km photo markers when playing/paused */}
        {hud.phase === 'playing' || hud.phase === 'paused' ? (
          <div className="pointer-events-auto bg-[#11151b]/90 border border-white/14 rounded-xl px-3.5 py-2 min-w-[208px] sm:min-w-[280px]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1" aria-label={`${hud.lives} of ${hud.maxLives} lives left`}>
                {Array.from({ length: hud.maxLives }).map((_, i) => (
                  <Heart
                    key={i}
                    className={`w-4 h-4 ${
                      i < hud.lives
                        ? 'text-red-500 fill-red-500'
                        : 'text-slate-600 fill-slate-800/40'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[11px] font-semibold text-slate-200 truncate">
                L{hud.levelId} · {hud.levelName}
              </span>
              <span className="font-display text-xs font-semibold text-amber-300 tabular-nums shrink-0">
                {distanceKm}/{totalKm} km
              </span>
            </div>

            {/* Progress track with small photo markers at every 1 km */}
            <div className="mt-3.5 mb-2.5 h-2 rounded-full bg-white/12 relative">
              <div
                className="h-full bg-amber-500 transition-[width] duration-100 rounded-full"
                style={{ width: `${progressPct}%` }}
              />
              {Array.from({ length: hud.totalKm }, (_, i) => i + 1).map((km) => {
                const pct = (km / hud.totalKm) * 100;
                const reached = hud.distanceM >= km * 1000 - 15;
                return (
                  <div
                    key={km}
                    style={{ left: `${pct}%` }}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none"
                  >
                    <img
                      src={markerImgSrc}
                      alt={`${km} km`}
                      onError={() => {
                        if (markerImgSrc !== MARKER_FALLBACK_URL) setMarkerImgSrc(MARKER_FALLBACK_URL);
                      }}
                      className={`w-4 h-4 sm:w-[18px] sm:h-[18px] rounded-full object-cover object-top border ${
                        reached
                          ? 'border-amber-300 shadow-[0_0_6px_rgba(251,191,36,0.75)]'
                          : 'border-white/60 opacity-90'
                      }`}
                    />
                    <span
                      className={`absolute top-[18px] text-[8px] leading-none font-display tabular-nums ${
                        reached ? 'text-amber-300 font-bold' : 'text-slate-400'
                      }`}
                    >
                      {km}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-1 flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
              <span>{formatTime(hud.elapsedSec)}</span>
              <span className="flex items-center gap-1">
                <Flag className="w-3 h-3 text-amber-400" />
                {hud.isFinalHome ? 'HOME' : 'FINISH'}
              </span>
            </div>
          </div>
        ) : (
          <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#11151b]/82 border border-white/12">
            <span className="font-display text-sm font-bold tracking-wider text-amber-400">
              GHAT DRIVE
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-xs text-slate-300 tabular-nums">{hud.fps} FPS</span>
          </div>
        )}

        {/* Right side: Effects Menu, Audio, Pause */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEffectsOpen((prev) => !prev)}
            className={`h-10 px-3 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              effectsOpen
                ? 'bg-amber-500 text-slate-950 border-amber-300'
                : 'bg-[#11151b]/88 text-white border-white/16 hover:bg-[#1a2029]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Effects</span>
            <span className="font-display tabular-nums opacity-80">
              {activeEffectCount}/10
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="h-10 w-10 rounded-xl bg-[#11151b]/88 hover:bg-[#1a2029] border border-white/16 text-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {(hud.phase === 'playing' || hud.phase === 'paused') && (
            <button
              type="button"
              onClick={() => engineRef.current?.togglePause()}
              aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
              className="h-10 w-10 rounded-xl bg-[#11151b]/88 hover:bg-[#1a2029] border border-white/16 text-slate-200 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              {hud.phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Transient crash/barrier warning banner */}
      {hud.phase === 'playing' && hud.warningText && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-4 py-1.5 rounded-lg bg-red-600/92 border border-red-300/60 font-display text-sm font-bold text-white tracking-wide">
          {hud.warningText}
        </div>
      )}

      {/* START SCREEN — anchored neatly to bottom/top so center 3D car & mountain vista shine! */}
      {hud.phase === 'start' && !webglError && (
        <div className="fixed inset-x-0 bottom-0 z-20 pointer-events-none p-5 sm:p-8 flex flex-col items-center">
          <div className="w-full max-w-xl pointer-events-auto rounded-2xl bg-[#11151b]/88 border border-white/14 p-5 sm:p-6 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-wide text-white leading-none">
                  Ghat Drive
                </h1>
                <p className="text-sm text-slate-300 mt-2">
                  Level {hud.levelId}: <span className="text-amber-300 font-semibold">{hud.levelName}</span> ({hud.totalKm} km) — {activeLevelMeta.subtitle}.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setLevelSelectOpen(true)}
                  className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/16 border border-white/14 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center justify-center gap-2"
                >
                  <Layers className="w-4 h-4 text-amber-400" />
                  Levels
                </button>
                <button
                  type="button"
                  onClick={handleStart}
                  className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-display text-base font-bold tracking-wider transition-all whitespace-nowrap cursor-pointer flex items-center justify-center gap-2"
                >
                  <Play className="w-5 h-5 fill-slate-950" />
                  Start Driving
                </button>
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5 text-xs text-slate-400">
              <div className="flex flex-wrap items-center gap-2.5">
                {offlineReady ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Ready to play offline
                  </span>
                ) : (
                  <span>Controls: Touch buttons or Arrow / WASD keys</span>
                )}
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                    <WifiOff className="w-3.5 h-3.5" />
                    Offline
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <PWAInstallButton />
                <div className="flex items-center gap-1">
                  {(['low', 'medium', 'high'] as QualityLevel[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSetQuality(q)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer ${
                        quality === q
                          ? 'bg-white/16 text-amber-300 border border-amber-400/40'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transient offline cache completion toast */}
      {showReadyToast && (
        <button
          type="button"
          onClick={dismissToast}
          className="fixed bottom-4 left-4 z-50 px-3.5 py-2 rounded-xl bg-emerald-950/95 border border-emerald-400/50 text-emerald-200 text-xs font-semibold shadow-xl flex items-center gap-2 cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          Ready to play offline
        </button>
      )}

      {/* Subtle offline badge when disconnected during gameplay */}
      {!isOnline && !showReadyToast && hud.phase === 'playing' && (
        <div className="fixed top-[106px] left-3 sm:left-4 z-30 pointer-events-none px-2.5 py-1 rounded-lg bg-[#11151b]/90 border border-amber-400/40 text-amber-300 text-[11px] font-semibold flex items-center gap-1.5">
          <WifiOff className="w-3 h-3" />
          Offline
        </div>
      )}

      {/* ACTIVE DRIVING SPEEDOMETER & TOUCH CONTROLS */}
      {hud.phase === 'playing' && (
        <>
          {/* Compact Speedometer positioned above touch pads on narrow phones, centered at bottom on wider screens */}
          <div className="fixed bottom-[106px] sm:bottom-4 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center">
            <div className="bg-[#11151b]/88 border border-white/16 rounded-2xl px-4 py-2 min-w-[112px] text-center">
              <div className="flex items-baseline justify-center gap-1.5">
                <span className="font-display text-3xl sm:text-4xl font-bold text-white leading-none tabular-nums">
                  {hud.speedKmh}
                </span>
                <span className="text-[11px] font-semibold text-amber-400">km/h</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full transition-[width] duration-75"
                  style={{ width: `${speedPct}%` }}
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400 font-display tabular-nums">
                <span>G{hud.gear}</span>
                <span>{hud.fps} FPS</span>
              </div>
            </div>
          </div>

          <TouchControls controls={controls} onControlChange={updateControl} />
        </>
      )}

      {/* PAUSED OVERLAY */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55">
          <div className="w-full max-w-xs rounded-2xl bg-[#11151b]/95 border border-white/16 p-6 text-center space-y-4">
            <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
            <p className="text-sm text-slate-300 tabular-nums">
              {distanceKm} / {totalKm} km · {hud.lives} lives left
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold tracking-wider cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.restartGame()}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/16 text-white text-sm font-semibold cursor-pointer"
              >
                Restart
              </button>
              <button
                type="button"
                onClick={() => setLevelSelectOpen(true)}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/16 text-white text-sm font-semibold cursor-pointer"
              >
                Levels
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="w-full py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Back to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULL-SCREEN VICTORY SCREEN (shown only when level/game is successfully finished) */}
      {hud.phase === 'won' && (
        <div className="fixed inset-0 z-40 bg-[#0b0f16] flex flex-col justify-between p-4 sm:p-6 overflow-hidden">
          {/* Header strictly above photo — never covers face */}
          <div className="text-center shrink-0 pb-2">
            <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-wider text-amber-400 leading-tight">
              MISSION COMPLETED
            </h2>
            <p className="text-base sm:text-xl font-semibold text-white mt-0.5">
              Mubarak ho!
            </p>
          </div>

          {/* Center large uncropped full portrait keeping exact aspect ratio */}
          <div className="flex-1 min-h-0 flex items-center justify-center py-2">
            <img
              src="/assets/driver_victory_full.jpg"
              alt="Mission completed portrait"
              onError={(e) => {
                const target = e.currentTarget;
                if (!target.dataset.fallback) {
                  target.dataset.fallback = '1';
                  target.src =
                    '/assets/aistudio/file_0000000065e0921196bb3e6970ec5c52_adc5b5f4.png';
                }
              }}
              className="max-h-full max-w-full w-auto h-auto object-contain rounded-2xl border-2 border-amber-400/60 shadow-2xl"
            />
          </div>

          {/* Stats & action buttons strictly below photo — never covers face */}
          <div className="w-full max-w-md mx-auto shrink-0 pt-2 space-y-2.5">
            <div className="flex items-center justify-center gap-5 text-xs text-slate-300 tabular-nums">
              <span>
                Time: <strong className="text-amber-300">{formatTime(hud.elapsedSec)}</strong>
              </span>
              <span>
                Near Miss: <strong className="text-white">{hud.nearMisses}</strong>
              </span>
              <span>
                Best:{' '}
                <strong className="text-white">
                  {hud.bestTimeSec ? formatTime(hud.bestTimeSec) : '—'}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleStart}
                className="flex-1 py-3 px-4 rounded-xl bg-white/12 hover:bg-white/20 border border-white/16 text-white font-display text-sm sm:text-base font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
              {hasNextLevel ? (
                <button
                  type="button"
                  onClick={handleNextLevel}
                  className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-sm sm:text-base font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  Next Level
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setLevelSelectOpen(true)}
                  className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-sm sm:text-base font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  Levels
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER SCREEN */}
      {hud.phase === 'gameover' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/62">
          <div className="w-full max-w-sm rounded-2xl bg-[#11151b]/95 border border-red-500/45 p-6 text-center space-y-4 shadow-2xl">
            <h2 className="font-display text-3xl font-bold text-red-400">Game Over</h2>
            <p className="text-sm text-slate-300">
              All 3 lives lost on the mountain road. Watch for oncoming trucks around bends.
            </p>
            <div className="grid grid-cols-2 gap-3 py-3 border-y border-white/10 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-400">Distance</div>
                <div className="font-display text-xl font-bold text-white">
                  {distanceKm} / {totalKm} km
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Time</div>
                <div className="font-display text-xl font-bold text-amber-300">
                  {formatTime(hud.elapsedSec)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleStart}
              className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Try Again
            </button>
          </div>
        </div>
      )}

      {/* Level Select Modal (5 progressive levels with localStorage lock/unlock state) */}
      {levelSelectOpen && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/72">
          <div className="w-full max-w-md max-h-[88vh] flex flex-col rounded-2xl bg-[#141920] border border-white/16 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl font-bold text-white tracking-wide">
                  Select Level
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Finish each mountain road to unlock the next.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLevelSelectOpen(false)}
                aria-label="Close level select"
                className="w-9 h-9 rounded-lg bg-white/8 hover:bg-white/14 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-2.5 overflow-y-auto">
              {LEVELS.map((lvl) => {
                const unlocked = lvl.id <= progress.unlockedLevel;
                const completed = progress.completedLevels.includes(lvl.id);
                const best = progress.bestTimes[lvl.id];
                const isCurrent = lvl.id === hud.levelId;

                return (
                  <button
                    key={lvl.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handleSelectLevel(lvl.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                      !unlocked
                        ? 'bg-white/[0.03] border-white/8 opacity-55 cursor-not-allowed'
                        : isCurrent
                          ? 'bg-amber-500/14 border-amber-400/60 hover:bg-amber-500/20 cursor-pointer'
                          : 'bg-white/[0.06] border-white/12 hover:bg-white/[0.11] cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-xs font-bold text-amber-400">
                          L{lvl.id}
                        </span>
                        <span className="font-display text-base font-bold text-white truncate">
                          {lvl.name}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-300 tabular-nums shrink-0">
                          {lvl.distanceKm} km
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 truncate">
                        {lvl.subtitle}
                      </p>
                      {best !== undefined && (
                        <p className="text-[10px] text-amber-300/90 mt-1 tabular-nums">
                          Best: {formatTime(best)}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0">
                      {!unlocked ? (
                        <Lock className="w-5 h-5 text-slate-500" />
                      ) : completed ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <Play className="w-5 h-5 text-amber-400 fill-amber-400" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Live 10-Effect Toggle Drawer */}
      <EffectsDrawer
        open={effectsOpen}
        effects={effects}
        quality={quality}
        fps={hud.fps}
        onClose={() => setEffectsOpen(false)}
        onToggleEffect={handleToggleEffect}
        onSetAllEffects={handleSetAllEffects}
        onSetQuality={handleSetQuality}
      />
    </main>
  );
}
