import { X } from 'lucide-react';
import {
  EFFECT_DEFINITIONS,
  type EffectKey,
  type EffectsState,
  type QualityLevel,
} from '../game/types';

interface EffectsDrawerProps {
  open: boolean;
  effects: EffectsState;
  quality: QualityLevel;
  fps: number;
  onClose: () => void;
  onToggleEffect: (key: EffectKey, enabled: boolean) => void;
  onSetAllEffects: (enabled: boolean) => void;
  onSetQuality: (q: QualityLevel) => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityLevel; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

export function EffectsDrawer({
  open,
  effects,
  quality,
  fps,
  onClose,
  onToggleEffect,
  onSetAllEffects,
  onSetQuality,
}: EffectsDrawerProps) {
  if (!open) return null;

  const activeCount = EFFECT_DEFINITIONS.filter((def) => effects[def.id]).length;

  return (
    <aside
      aria-label="Graphics Effects Menu"
      className="fixed top-0 right-0 z-40 h-full w-[min(368px,92vw)] flex flex-col bg-[#11151b]/95 border-l border-white/12 text-slate-100 shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 shrink-0">
        <div>
          <h2 className="font-display text-lg font-bold tracking-wide text-white leading-tight">
            Effects Menu
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
            {activeCount} / {EFFECT_DEFINITIONS.length} active · {fps} FPS
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close effects menu"
          className="h-10 w-10 flex items-center justify-center rounded-lg bg-white/8 hover:bg-white/16 text-slate-200 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Quality & Bulk Controls */}
      <div className="px-4 py-3 border-b border-white/10 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-300">Quality</span>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-black/45 border border-white/10">
            {QUALITY_OPTIONS.map((opt) => {
              const active = quality === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSetQuality(opt.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/8'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSetAllEffects(true)}
            className="flex-1 py-2 px-3 rounded-lg bg-white/8 hover:bg-white/14 border border-white/10 text-xs font-semibold text-amber-300 transition-colors cursor-pointer"
          >
            Turn All On
          </button>
          <button
            type="button"
            onClick={() => onSetAllEffects(false)}
            className="flex-1 py-2 px-3 rounded-lg bg-white/5 hover:bg-white/12 border border-white/10 text-xs font-semibold text-slate-300 transition-colors cursor-pointer"
          >
            Turn All Off
          </button>
        </div>
      </div>

      {/* 10 Effect Toggles with Roman Urdu one-line explanations */}
      <div className="flex-1 overflow-y-auto effects-scroll px-3 py-2 divide-y divide-white/8">
        {EFFECT_DEFINITIONS.map((def) => {
          const isOn = effects[def.id];
          return (
            <button
              key={def.id}
              type="button"
              onClick={() => onToggleEffect(def.id, !isOn)}
              aria-pressed={isOn}
              className="w-full py-3 px-2 flex items-center justify-between gap-3 text-left hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-xs font-semibold text-amber-400 tabular-nums shrink-0">
                    {def.number}.
                  </span>
                  <span className="text-sm font-semibold text-white truncate">
                    {def.name}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-snug">
                  {def.romanUrdu}
                </p>
              </div>

              <span
                className={`shrink-0 px-2.5 py-1 rounded-md text-xs font-bold tracking-wide transition-colors border ${
                  isOn
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-800/90 text-slate-400 border-white/12'
                }`}
              >
                {isOn ? 'ON' : 'OFF'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Footer note */}
      <div className="px-4 py-2.5 border-t border-white/10 text-[11px] text-slate-400 shrink-0">
        Changes apply live on the road. Press E anytime to toggle this panel.
      </div>
    </aside>
  );
}
